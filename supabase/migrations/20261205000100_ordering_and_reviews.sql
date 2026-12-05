-- ============================================================================
-- DomiTacos · Pedidos transaccionales, reseñas y Realtime
--
-- Aplicar después de 20261204000200_rls.sql:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
--     -f supabase/migrations/20261205000100_ordering_and_reviews.sql
--
-- Qué agrega:
--   · Campos que el frontend ya usaba en localStorage: propina, confirmación
--     por WhatsApp, imagen del ítem y orden del menú.
--   · Tabla de reseñas.
--   · Funciones RPC atómicas para crear pedidos y cobrar mesas sin confiar en
--     los totales que calcula el navegador.
--   · Publicación Realtime para pedidos, ítems y menú.
-- ============================================================================

-- ── Campos faltantes ────────────────────────────────────────────────────────
alter table public.products
  add column if not exists sort_order integer not null default 0;

-- El menú del prototipo tiene un orden curado; lo conservamos.
update public.products p
set sort_order = v.sort_order
from (values
  ('pastor', 1), ('quesabirria', 2), ('carnitas', 3), ('gobernador', 4),
  ('camaron', 5), ('birria', 6), ('pollo', 7), ('nachos', 8),
  ('guacamole', 9), ('horchata', 10)
) as v(id, sort_order)
where p.id = v.id and p.sort_order = 0;

alter table public.orders
  add column if not exists tip integer not null default 0 check (tip >= 0),
  add column if not exists whatsapp_confirmed_at timestamptz;

alter table public.order_items
  add column if not exists image text not null default '';

-- "Té" es un nombre válido de dos letras.
alter table public.products drop constraint if exists products_name_check;
alter table public.products
  add constraint products_name_check check (char_length(name) >= 2);

-- ── Reseñas ─────────────────────────────────────────────────────────────────
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders (id) on delete set null,
  name text not null check (char_length(name) between 1 and 80),
  rating smallint not null check (rating between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 1200),
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists reviews_created_at_idx
  on public.reviews (created_at desc);

alter table public.reviews enable row level security;

drop policy if exists reviews_select on public.reviews;
create policy reviews_select on public.reviews
  for select to anon, authenticated
  using (true);

drop policy if exists reviews_insert on public.reviews;
create policy reviews_insert on public.reviews
  for insert to authenticated
  with check (
    auth.uid() is not null
    and (
      order_id is null
      or exists (
        select 1
        from public.orders o
        where o.id = reviews.order_id
          and (o.customer_id = auth.uid() or public.is_staff())
      )
    )
  );

grant select on public.reviews to anon, authenticated;
grant insert on public.reviews to authenticated;

-- Solo las reseñas ligadas a un pedido pueden marcarse como verificadas.
create or replace function public.set_review_verified()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.verified := new.order_id is not null;
  return new;
end;
$$;

drop trigger if exists reviews_verified on public.reviews;
create trigger reviews_verified
  before insert on public.reviews
  for each row execute function public.set_review_verified();

-- ── Roles: permitir el arranque desde el panel de Supabase ───────────────────
-- En el SQL Editor no hay auth.uid(); solo ese contexto privilegiado (o un
-- admin autenticado) puede cambiar roles.
create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role
     and auth.uid() is not null
     and not public.is_admin() then
    raise exception 'Solo un administrador puede cambiar roles';
  end if;
  return new;
end;
$$;

-- ── Crear pedido (totales calculados en el servidor) ────────────────────────
create or replace function public.place_order(
  p_service_type public.service_type,
  p_table_number integer,
  p_customer_name text,
  p_phone text,
  p_address text,
  p_address_notes text,
  p_payment_method public.payment_method,
  p_tip integer,
  p_eta_minutes integer,
  p_items jsonb,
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

  if p_service_type = 'dine_in' and p_table_number is null then
    raise exception 'El servicio en mesa requiere un número de mesa'
      using errcode = '22023';
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'El pedido no tiene productos' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);
    if v_quantity <= 0 then
      continue;
    end if;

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
    address, address_notes, payment_method, subtotal, delivery_fee, total,
    tip, eta_minutes, waiter
  ) values (
    p_service_type,
    p_table_number,
    case when v_is_staff then null else v_uid end,
    coalesce(nullif(trim(p_customer_name), ''), 'Cliente DomiTacos'),
    coalesce(p_phone, ''),
    coalesce(p_address, ''),
    coalesce(p_address_notes, ''),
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

-- ── Cobros atómicos ─────────────────────────────────────────────────────────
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
  if not public.is_staff() then
    raise exception 'Solo el personal puede cobrar' using errcode = '42501';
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
  if not public.is_staff() then
    raise exception 'Solo el personal puede cobrar' using errcode = '42501';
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
  if not public.is_staff() then
    raise exception 'Solo el personal puede liberar mesas' using errcode = '42501';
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
  if not public.is_staff() then
    raise exception 'Solo el personal puede reabrir mesas' using errcode = '42501';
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

create or replace function public.confirm_order_whatsapp(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
begin
  update public.orders
     set whatsapp_confirmed_at = now()
   where id = p_order_id
     and (customer_id = auth.uid() or public.is_staff());

  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;

-- ── Permisos de las funciones ───────────────────────────────────────────────
grant execute on function public.place_order(
  public.service_type, integer, text, text, text, text,
  public.payment_method, integer, integer, jsonb, text
) to authenticated;

-- Los pedidos y sus líneas solo se crean con la RPC atómica, que calcula los
-- precios en el servidor. Así nadie puede insertar un pedido "barato" por REST.
revoke insert on public.orders from anon, authenticated;
revoke insert, update, delete on public.order_items from anon, authenticated;

grant execute on function public.pay_table(integer, public.payment_method) to authenticated;
grant execute on function public.pay_order(uuid, public.payment_method) to authenticated;
grant execute on function public.release_table(integer) to authenticated;
grant execute on function public.reopen_table(integer) to authenticated;
grant execute on function public.confirm_order_whatsapp(uuid) to authenticated;

-- ── Realtime ────────────────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.orders;
exception when duplicate_object then null;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.order_items;
exception when duplicate_object then null;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.products;
exception when duplicate_object then null;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.reviews;
exception when duplicate_object then null;
end;
$$;
