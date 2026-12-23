-- DomiTacos · Matriz de operaciones por rol
--
-- Separa lo que puede hacer cada rol operativo:
--   · cocina (kitchen): preparar pedidos (pending ↔ ready).
--   · mesero: comandas de mesa, servir, cobrar y liberar mesas.
--   · domiciliario (delivery): ruta de entrega y validación de WhatsApp.
--   · administrador/superadmin: supervisión y gestión completa.
--
-- Cierra dos permisos que estaban de más:
--   1. Cobrar/liberar/reabrir mesas ya no es para todo el personal.
--   2. Cocina y domiciliario ya no pueden crear pedidos como personal.

create or replace function public.can_operate_tables()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.my_role() in ('admin', 'superadmin', 'mesero');
$$;

revoke all on function public.can_operate_tables()
  from public, anon, authenticated;

-- ── Cobros y mesas: solo mesero/administrador ──────────────────────────────

create or replace function public.pay_table(
  p_table_number integer,
  p_method public.payment_method
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total integer := 0;
begin
  if not public.can_operate_tables() then
    raise exception 'Solo un mesero o administrador puede cobrar'
      using errcode = '42501';
  end if;

  with paid as (
    update public.orders
       set paid_at = now(),
           payment_method = p_method
     where service_type = 'dine_in'
       and table_number = p_table_number
       and paid_at is null
       and table_released_at is null
    returning total
  )
  select coalesce(sum(total), 0)::integer into v_total from paid;

  return v_total;
end;
$$;

create or replace function public.pay_order(
  p_order_id uuid,
  p_method public.payment_method
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total integer := 0;
begin
  if not public.can_operate_tables() then
    raise exception 'Solo un mesero o administrador puede cobrar'
      using errcode = '42501';
  end if;

  with paid as (
    update public.orders
       set paid_at = now(),
           payment_method = p_method
     where id = p_order_id
       and paid_at is null
    returning total
  )
  select coalesce(sum(total), 0)::integer into v_total from paid;

  return v_total;
end;
$$;

create or replace function public.release_table(p_table_number integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_open integer := 0;
  v_blocked integer := 0;
begin
  if not public.can_operate_tables() then
    raise exception 'Solo un mesero o administrador puede liberar mesas'
      using errcode = '42501';
  end if;

  select count(*) into v_open
  from public.orders
  where service_type = 'dine_in'
    and table_number = p_table_number
    and table_released_at is null;

  if v_open = 0 then
    return false;
  end if;

  select count(*) into v_blocked
  from public.orders
  where service_type = 'dine_in'
    and table_number = p_table_number
    and table_released_at is null
    and (status <> 'delivered' or paid_at is null);

  if v_blocked > 0 then
    return false;
  end if;

  update public.orders
     set table_released_at = now()
   where service_type = 'dine_in'
     and table_number = p_table_number
     and table_released_at is null;

  return true;
end;
$$;

create or replace function public.reopen_table(p_table_number integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
begin
  if not public.can_operate_tables() then
    raise exception 'Solo un mesero o administrador puede reabrir mesas'
      using errcode = '42501';
  end if;

  update public.orders
     set paid_at = null
   where service_type = 'dine_in'
     and table_number = p_table_number
     and table_released_at is null
     and paid_at is not null;

  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;

create or replace function public.place_order(
  p_service_type public.service_type,
  p_table_number integer,
  p_customer_name text,
  p_phone text,
  p_address text,
  p_address_notes text,
  p_address_latitude numeric default null,
  p_address_longitude numeric default null,
  p_payment_method public.payment_method default 'cash',
  p_tip integer default 0,
  p_eta_minutes integer default 38,
  p_items jsonb default '[]'::jsonb,
  p_waiter text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_is_staff boolean := public.is_staff();
  v_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_existing public.orders;
  v_order public.orders;
  v_product public.products;
  v_item jsonb;
  v_items jsonb := '[]'::jsonb;
  v_quantity integer;
  v_subtotal integer := 0;
  v_delivery_fee integer := 0;
  v_tip integer := greatest(0, coalesce(p_tip, 0));
begin
  if v_uid is null then
    raise exception 'Se requiere una sesión para crear el pedido'
      using errcode = '28000';
  end if;

  if v_is_staff
     and public.my_role() not in ('admin', 'superadmin', 'mesero') then
    raise exception 'Solo un mesero o administrador puede crear pedidos del personal'
      using errcode = '42501';
  end if;

  if v_key is null or char_length(v_key) < 8 or char_length(v_key) > 128 then
    raise exception 'El pedido requiere una clave de idempotencia válida'
      using errcode = '22023';
  end if;

  -- Reintento secuencial: devolver el primer resultado sin crear otro pedido.
  select * into v_existing
    from public.orders
   where idempotency_key = v_key;

  if found then
    if v_existing.created_by is distinct from v_uid then
      raise exception 'La clave de idempotencia no pertenece a este usuario'
        using errcode = '42501';
    end if;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'product_id', oi.product_id,
          'name', oi.name,
          'price', oi.price,
          'quantity', oi.quantity,
          'notes', oi.notes,
          'image', oi.image
        )
        order by oi.id
      ),
      '[]'::jsonb
    )
      into v_items
      from public.order_items oi
     where oi.order_id = v_existing.id;

    return jsonb_build_object('order', to_jsonb(v_existing), 'items', v_items);
  end if;

  if not v_is_staff
     and char_length(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g')) < 7 then
    raise exception 'El pedido requiere un teléfono válido para verificación por WhatsApp'
      using errcode = '22023';
  end if;

  if p_service_type = 'delivery' then
    if p_address_latitude is null or p_address_longitude is null then
      raise exception 'La entrega requiere una ubicación seleccionada en Zipaquirá'
        using errcode = '22023';
    end if;
    if not (
      p_address_latitude between 4.955 and 5.105
      and p_address_longitude between -74.095 and -73.920
    ) then
      raise exception 'La dirección está fuera de la zona de entrega de Zipaquirá'
        using errcode = '22023';
    end if;
  end if;

  if p_service_type = 'dine_in' and p_table_number is null then
    raise exception 'El servicio en mesa requiere un número de mesa'
      using errcode = '22023';
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'El pedido no tiene productos' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);
    if v_quantity <= 0 then continue; end if;

    select * into v_product
      from public.products
     where id = (v_item ->> 'product_id');

    if not found or not v_product.available then
      raise exception 'Producto no disponible: %', v_item ->> 'product_id'
        using errcode = '22023';
    end if;

    v_subtotal := v_subtotal + (v_product.price * v_quantity);
    v_items := v_items || jsonb_build_object(
      'product_id', v_product.id,
      'name', v_product.name,
      'price', v_product.price,
      'quantity', v_quantity,
      'notes', coalesce(v_item ->> 'notes', ''),
      'image', v_product.image
    );
  end loop;

  if jsonb_array_length(v_items) = 0 then
    raise exception 'El pedido no tiene productos válidos' using errcode = '22023';
  end if;

  if p_service_type = 'delivery' then
    select delivery_fee into v_delivery_fee
      from public.business_settings
     where id = 1;
  end if;

  insert into public.orders (
    service_type, table_number, customer_id, created_by, idempotency_key,
    customer_name, phone,
    address, address_notes, address_latitude, address_longitude,
    payment_method, subtotal, delivery_fee, total, tip, eta_minutes, waiter
  ) values (
    p_service_type,
    p_table_number,
    case when v_is_staff then null else v_uid end,
    v_uid,
    v_key,
    coalesce(nullif(trim(p_customer_name), ''), 'Cliente DomiTacos'),
    coalesce(p_phone, ''),
    coalesce(p_address, ''),
    coalesce(p_address_notes, ''),
    case when p_service_type = 'delivery' then p_address_latitude else null end,
    case when p_service_type = 'delivery' then p_address_longitude else null end,
    p_payment_method,
    v_subtotal,
    coalesce(v_delivery_fee, 0),
    v_subtotal + coalesce(v_delivery_fee, 0) + v_tip,
    v_tip,
    p_eta_minutes,
    case when v_is_staff then nullif(trim(coalesce(p_waiter, '')), '') else null end
  )
  on conflict (idempotency_key) do nothing
  returning * into v_order;

  if not found then
    -- Otro intento concurrente con la misma clave ganó la carrera. La
    -- restricción única garantiza que solo exista un pedido para esa clave.
    select * into v_existing
      from public.orders
     where idempotency_key = v_key;

    if not found then
      raise exception 'No se pudo resolver el pedido idempotente'
        using errcode = '40001';
    end if;

    if v_existing.created_by is distinct from v_uid then
      raise exception 'La clave de idempotencia no pertenece a este usuario'
        using errcode = '42501';
    end if;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'product_id', oi.product_id,
          'name', oi.name,
          'price', oi.price,
          'quantity', oi.quantity,
          'notes', oi.notes,
          'image', oi.image
        )
        order by oi.id
      ),
      '[]'::jsonb
    )
      into v_items
      from public.order_items oi
     where oi.order_id = v_existing.id;

    return jsonb_build_object('order', to_jsonb(v_existing), 'items', v_items);
  end if;

  insert into public.order_items
    (order_id, product_id, name, price, quantity, notes, image)
  select
    v_order.id,
    (entry ->> 'product_id'),
    (entry ->> 'name'),
    (entry ->> 'price')::integer,
    (entry ->> 'quantity')::integer,
    coalesce(entry ->> 'notes', ''),
    coalesce(entry ->> 'image', '')
  from jsonb_array_elements(v_items) as entry;

  return jsonb_build_object(
    'order', to_jsonb(v_order),
    'items', v_items
  );
end;
$$;

revoke all on function public.place_order(
  public.service_type, integer, text, text, text, text, numeric, numeric,
  public.payment_method, integer, integer, jsonb, text, text
) from public, anon, authenticated;
grant execute on function public.place_order(
  public.service_type, integer, text, text, text, text, numeric, numeric,
  public.payment_method, integer, integer, jsonb, text, text
) to authenticated;
