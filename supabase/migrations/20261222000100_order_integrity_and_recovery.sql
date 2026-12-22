-- ============================================================================
-- DomiTacos · Integridad de pedidos: estados, idempotencia y recuperación
--
-- Aplicar después de 20261221000300_allow_delivery_payment_update.sql:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
--     -f supabase/migrations/20261222000100_order_integrity_and_recovery.sql
--
-- Qué agrega:
--   · Máquina de estados validada en la base (rol + tipo de servicio).
--   · Versión optimista en pedidos y RPC transaccional update_order_status.
--   · Clave de idempotencia en place_order para evitar comandas duplicadas.
--   · RPC get_my_pending_order para recuperar el pedido pendiente propio
--     aunque la RLS de lectura directa aún no lo exponga por WhatsApp.
--   · Cierre de escrituras directas del cliente sobre public.orders.
-- ============================================================================

-- ── 1. Columnas de control ──────────────────────────────────────────────────
alter table public.orders
  add column if not exists version integer not null default 1,
  add column if not exists idempotency_key text,
  add column if not exists created_by uuid
    references auth.users (id) on delete set null;

comment on column public.orders.version is
  'Versión optimista incrementada por cada actualización real de la fila.';
comment on column public.orders.idempotency_key is
  'Clave única por intento de creación de pedido; reintentos devuelven el mismo pedido.';
comment on column public.orders.created_by is
  'auth.uid() que creó el pedido, sea cliente o personal; dueño de la clave de idempotencia.';

-- Los pedidos anteriores fueron creados por su cliente (si tenían dueño).
update public.orders
   set created_by = customer_id
 where created_by is null
   and customer_id is not null;

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'orders_idempotency_key_length_check'
       and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_idempotency_key_length_check
      check (
        idempotency_key is null
        or char_length(idempotency_key) between 8 and 128
      );
  end if;

  if not exists (
    select 1
      from pg_constraint
     where conname = 'orders_idempotency_key_key'
       and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_idempotency_key_key unique (idempotency_key);
  end if;
end;
$$;

create index if not exists orders_created_by_idx
  on public.orders (created_by);

-- ── 2. Versión optimista ────────────────────────────────────────────────────
create or replace function public.orders_bump_version()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.version := coalesce(old.version, 1) + 1;
  return new;
end;
$$;

drop trigger if exists orders_bump_version on public.orders;
create trigger orders_bump_version
  before update on public.orders
  for each row execute function public.orders_bump_version();

-- ── 3. Máquina de estados ───────────────────────────────────────────────────
-- dine_in:  pending ↔ ready → delivered
-- delivery: pending ↔ ready → picked_up → on_the_way → delivered
-- El mismo estado no es una transición: los reintentos idempotentes se
-- resuelven sin escribir en update_order_status.
create or replace function public.order_status_transition_allowed(
  p_service_type public.service_type,
  p_from public.order_status,
  p_to public.order_status,
  p_role public.app_role
)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select case
    when p_from = p_to then false
    when p_role in ('admin', 'superadmin') then
      case p_service_type
        when 'dine_in' then
          (p_from = 'pending' and p_to = 'ready')
          or (p_from = 'ready' and p_to = 'pending')
          or (p_from = 'ready' and p_to = 'delivered')
        when 'delivery' then
          (p_from = 'pending' and p_to = 'ready')
          or (p_from = 'ready' and p_to = 'pending')
          or (p_from = 'ready' and p_to = 'picked_up')
          or (p_from = 'picked_up' and p_to = 'on_the_way')
          or (p_from = 'on_the_way' and p_to = 'delivered')
        else false
      end
    when p_role = 'kitchen' then
      (p_from = 'pending' and p_to = 'ready')
      or (p_from = 'ready' and p_to = 'pending')
    when p_role = 'mesero' then
      p_service_type = 'dine_in'
      and p_from = 'ready'
      and p_to = 'delivered'
    when p_role = 'delivery' then
      p_service_type = 'delivery'
      and (
        (p_from = 'ready' and p_to = 'picked_up')
        or (p_from = 'picked_up' and p_to = 'on_the_way')
        or (p_from = 'on_the_way' and p_to = 'delivered')
      )
    else false
  end;
$$;

-- Defensa en profundidad: aunque se conceda algún permiso de UPDATE en el
-- futuro, un cambio de estado inválido se rechaza en la propia tabla.
-- Las migraciones/operaciones de mantenimiento sin JWT (auth.uid() nulo) pasan.
create or replace function public.orders_status_transition_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role public.app_role;
begin
  if new.status is distinct from old.status and auth.uid() is not null then
    v_role := public.my_role();
    if not public.order_status_transition_allowed(
      old.service_type,
      old.status,
      new.status,
      v_role
    ) then
      raise exception 'Transición de estado no permitida: % a % para %',
        old.status, new.status, old.service_type
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists orders_status_transition_guard on public.orders;
create trigger orders_status_transition_guard
  before update of status on public.orders
  for each row execute function public.orders_status_transition_guard();

-- ── 4. RPC transaccional de cambio de estado ────────────────────────────────
create or replace function public.update_order_status(
  p_order_id uuid,
  p_status public.order_status,
  p_courier text default null,
  p_paid_at timestamptz default null,
  p_expected_version integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.app_role;
  v_order public.orders;
  v_courier text;
  v_paid_at timestamptz;
  v_updated public.orders;
begin
  if v_uid is null then
    raise exception 'Se requiere una sesión para actualizar el pedido'
      using errcode = '28000';
  end if;

  v_role := public.my_role();
  if v_role not in ('admin', 'superadmin', 'kitchen', 'mesero', 'delivery') then
    raise exception 'No tienes permiso para cambiar el estado del pedido'
      using errcode = '42501';
  end if;

  if p_status is null then
    raise exception 'El estado destino es obligatorio'
      using errcode = '22023';
  end if;

  -- Bloquea la fila hasta el final de la transacción: dos cambios concurrentes
  -- sobre el mismo pedido se serializan.
  select * into v_order
    from public.orders
   where id = p_order_id
   for update;

  if not found then
    raise exception 'No se encontró el pedido'
      using errcode = 'P0002';
  end if;

  if p_courier is not null and v_order.service_type <> 'delivery' then
    raise exception 'Solo los pedidos a domicilio tienen domiciliario'
      using errcode = '22023';
  end if;

  if p_paid_at is not null and p_status <> 'delivered' then
    raise exception 'Solo un pedido entregado puede registrarse como pagado aquí'
      using errcode = '22023';
  end if;

  -- Reintento con el mismo estado destino: éxito idempotente sin escribir ni
  -- incrementar la versión (así el doble clic no genera conflictos falsos).
  if v_order.status = p_status then
    return jsonb_build_object(
      'id', v_order.id,
      'status', v_order.status,
      'courier', v_order.courier,
      'paid_at', v_order.paid_at,
      'version', v_order.version,
      'updated_at', v_order.updated_at,
      'applied', false
    );
  end if;

  if p_expected_version is not null
     and v_order.version <> p_expected_version then
    raise exception 'El pedido fue modificado por otra persona. Recarga e inténtalo de nuevo.'
      using errcode = '40001';
  end if;

  if not public.order_status_transition_allowed(
    v_order.service_type,
    v_order.status,
    p_status,
    v_role
  ) then
    raise exception 'Transición de estado no permitida: % a %',
      v_order.status, p_status
      using errcode = '23514';
  end if;

  v_courier := case
    when v_order.service_type = 'delivery'
      then coalesce(nullif(trim(p_courier), ''), v_order.courier)
    else v_order.courier
  end;

  v_paid_at := case
    when p_status = 'delivered' then coalesce(v_order.paid_at, p_paid_at)
    else v_order.paid_at
  end;

  update public.orders
     set status = p_status,
         courier = v_courier,
         paid_at = v_paid_at
   where id = p_order_id
  returning * into v_updated;

  return jsonb_build_object(
    'id', v_updated.id,
    'status', v_updated.status,
    'courier', v_updated.courier,
    'paid_at', v_updated.paid_at,
    'version', v_updated.version,
    'updated_at', v_updated.updated_at,
    'applied', true
  );
end;
$$;

-- ── 5. Crear pedido con idempotencia ────────────────────────────────────────
-- Se elimina la versión de 13 argumentos para que PostgREST resuelva sin
-- ambigüedad la nueva firma con p_idempotency_key.
drop function if exists public.place_order(
  public.service_type,
  integer,
  text,
  text,
  text,
  text,
  numeric,
  numeric,
  public.payment_method,
  integer,
  integer,
  jsonb,
  text
);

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

-- ── 6. Recuperación del pedido propio no entregado ──────────────────────────
-- La RLS de lectura directa sigue exigiendo confirmación de WhatsApp para el
-- cliente, pero el dueño del pedido necesita recuperar su pedido pendiente
-- tras recargar o abandonar el flujo. Esta función solo expone pedidos cuyo
-- customer_id coincide con auth.uid().
create or replace function public.get_my_pending_order()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders;
  v_items jsonb;
begin
  if v_uid is null then
    return null;
  end if;

  select * into v_order
    from public.orders o
   where o.customer_id = v_uid
     and o.status <> 'delivered'
   order by o.created_at desc
   limit 1;

  if not found then
    return null;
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
   where oi.order_id = v_order.id;

  return jsonb_build_object('order', to_jsonb(v_order), 'items', v_items);
end;
$$;

-- ── 7. Endurecimiento de permisos ───────────────────────────────────────────
-- Los pedidos solo cambian de estado a través de update_order_status. Se
-- revocan permisos de tabla y de columnas concedidos en migraciones previas.
drop policy if exists orders_update on public.orders;
revoke update on table public.orders from public, anon, authenticated;
revoke update (status, courier, paid_at)
  on table public.orders
  from public, anon, authenticated;

revoke all on function public.order_status_transition_allowed(
  public.service_type, public.order_status, public.order_status, public.app_role
) from public, anon, authenticated;
revoke all on function public.orders_bump_version()
  from public, anon, authenticated;
revoke all on function public.orders_status_transition_guard()
  from public, anon, authenticated;

revoke all on function public.update_order_status(
  uuid, public.order_status, text, timestamptz, integer
) from public, anon, authenticated;
grant execute on function public.update_order_status(
  uuid, public.order_status, text, timestamptz, integer
) to authenticated;

revoke all on function public.place_order(
  public.service_type, integer, text, text, text, text, numeric, numeric,
  public.payment_method, integer, integer, jsonb, text, text
) from public, anon, authenticated;
grant execute on function public.place_order(
  public.service_type, integer, text, text, text, text, numeric, numeric,
  public.payment_method, integer, integer, jsonb, text, text
) to authenticated;

revoke all on function public.get_my_pending_order()
  from public, anon, authenticated;
grant execute on function public.get_my_pending_order()
  to authenticated;
