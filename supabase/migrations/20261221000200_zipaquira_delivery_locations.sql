-- DomiTacos · Direcciones verificadas dentro de Zipaquirá

alter table public.orders
  add column if not exists address_latitude numeric(9, 6),
  add column if not exists address_longitude numeric(9, 6);

alter table public.orders
  drop constraint if exists orders_delivery_coordinates_check;

alter table public.orders
  add constraint orders_delivery_coordinates_check
  check (
    address_latitude is null
    and address_longitude is null
    or (
      address_latitude between 4.955 and 5.105
      and address_longitude between -74.095 and -73.920
    )
  );

drop function if exists public.place_order(
  public.service_type,
  integer,
  text,
  text,
  text,
  text,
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
  p_waiter text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_staff boolean := public.is_staff();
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
    service_type, table_number, customer_id, customer_name, phone,
    address, address_notes, address_latitude, address_longitude,
    payment_method, subtotal, delivery_fee, total, tip, eta_minutes, waiter
  ) values (
    p_service_type,
    p_table_number,
    case when v_is_staff then null else v_uid end,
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
  returning * into v_order;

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
