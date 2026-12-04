-- ============================================================================
-- DomiTacos · Esquema base
-- PostgreSQL 15+ (Supabase)
--
-- Aplicar una sola vez:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
--     -f supabase/migrations/20261204000100_init.sql
--
-- Equivalencias con src/types.ts:
--   Product      -> public.products
--   Order        -> public.orders
--   OrderItem    -> public.order_items
--   StaffMember  -> public.staff
--   CustomerDetails -> columnas de public.orders
--   Role/Theme   -> public.profiles.role + preferencia local del cliente
-- ============================================================================

-- ── Tipos enumerados ────────────────────────────────────────────────────────
create type public.app_role as enum (
  'client', 'admin', 'kitchen', 'mesero', 'delivery', 'superadmin'
);

-- El estado legado "preparing" del prototipo se normaliza a "pending"
-- en el frontend, así que la base solo guarda los estados vigentes.
create type public.order_status as enum (
  'pending', 'ready', 'picked_up', 'on_the_way', 'delivered'
);

create type public.service_type as enum ('delivery', 'dine_in');
create type public.payment_method as enum ('cash', 'card');
create type public.staff_status as enum ('active', 'break', 'off');

-- ── Configuración del negocio (fila única) ──────────────────────────────────
create table public.business_settings (
  id smallint primary key default 1 check (id = 1),
  name text not null default 'DomiTacos Zipaquirá',
  address text not null default '',
  phone text not null default '',
  hours text not null default '',
  delivery_fee integer not null default 6000 check (delivery_fee >= 0),
  tax_rate numeric(5, 4) not null default 0.0800 check (tax_rate >= 0 and tax_rate < 1),
  updated_at timestamptz not null default now()
);

-- ── Perfiles (1:1 con auth.users) ───────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  role public.app_role not null default 'client',
  created_at timestamptz not null default now()
);

-- ── Menú ────────────────────────────────────────────────────────────────────
create table public.products (
  id text primary key,
  name text not null check (char_length(name) >= 3),
  description text not null default '',
  price integer not null check (price >= 0),
  category text not null,
  -- Ruta relativa ("images/…") o URL pública de Supabase Storage.
  image text not null default '',
  badge text,
  spicy smallint not null default 0 check (spicy between 0 and 3),
  available boolean not null default true,
  popular boolean not null default false,
  prep_time text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── Mesas ───────────────────────────────────────────────────────────────────
create table public.restaurant_tables (
  number integer primary key check (number > 0),
  zone text not null,
  seats integer not null check (seats > 0)
);

-- ── Pedidos ─────────────────────────────────────────────────────────────────
create sequence public.order_code_seq start with 1049;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  -- El código se genera en la base, no con max()+1 en el cliente.
  code text not null unique default ('DT-' || nextval('public.order_code_seq')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status public.order_status not null default 'pending',
  service_type public.service_type not null,
  table_number integer references public.restaurant_tables (number),
  -- Dueño del pedido cuando el cliente pidió desde su propio dispositivo.
  customer_id uuid references auth.users (id) on delete set null,
  customer_name text not null,
  phone text not null default '',
  address text not null default '',
  address_notes text not null default '',
  payment_method public.payment_method not null default 'cash',
  subtotal integer not null check (subtotal >= 0),
  delivery_fee integer not null default 0 check (delivery_fee >= 0),
  total integer not null check (total >= 0),
  eta_minutes integer,
  courier text,
  waiter text,
  paid_at timestamptz,
  table_released_at timestamptz,
  constraint dine_in_needs_table
    check (service_type <> 'dine_in' or table_number is not null)
);

-- ── Líneas de pedido (snapshot de nombre y precio) ──────────────────────────
create table public.order_items (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id text references public.products (id) on delete set null,
  -- Snapshot: si el menú cambia mañana, el recibo de ayer no cambia.
  name text not null,
  price integer not null check (price >= 0),
  quantity integer not null check (quantity > 0),
  notes text not null default ''
);

-- ── Personal ────────────────────────────────────────────────────────────────
create table public.staff (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles (id) on delete set null,
  name text not null,
  role text not null,
  phone text not null default '',
  shift text not null default '',
  status public.staff_status not null default 'active',
  deliveries integer not null default 0 check (deliveries >= 0),
  rating numeric(2, 1) check (rating is null or (rating >= 0 and rating <= 5)),
  created_at timestamptz not null default now()
);

-- ── Historial de estados (auditoría + tiempos de cocina) ────────────────────
create table public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  status public.order_status not null,
  changed_at timestamptz not null default now(),
  changed_by uuid references auth.users (id) on delete set null
);

-- ── Índices ─────────────────────────────────────────────────────────────────
create index orders_created_at_idx on public.orders (created_at desc);
create index orders_open_idx on public.orders (status)
  where status in ('pending', 'ready', 'picked_up', 'on_the_way');
create index orders_table_open_idx on public.orders (table_number)
  where table_released_at is null;
create index orders_customer_idx on public.orders (customer_id);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);
create index products_category_idx on public.products (category)
  where available;
create index status_history_order_idx
  on public.order_status_history (order_id, changed_at);

-- ── updated_at automático ───────────────────────────────────────────────────
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger products_touch
  before update on public.products
  for each row execute function public.touch_updated_at();

create trigger orders_touch
  before update on public.orders
  for each row execute function public.touch_updated_at();

create trigger settings_touch
  before update on public.business_settings
  for each row execute function public.touch_updated_at();

-- ── Perfil automático al registrarse ────────────────────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.email)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Historial de estados automático ─────────────────────────────────────────
create or replace function public.log_order_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.order_status_history (order_id, status, changed_by)
    values (new.id, new.status, auth.uid());
  end if;
  return new;
end;
$$;

create trigger orders_status_history
  after insert or update on public.orders
  for each row execute function public.log_order_status();

-- ── Vistas de reportes ──────────────────────────────────────────────────────
-- security_invoker: respeta las políticas RLS del usuario que consulta.
create view public.daily_sales
with (security_invoker = true) as
select
  (created_at at time zone 'America/Bogota')::date as day,
  count(*)::integer as orders,
  sum(total)::bigint as revenue,
  round(avg(total))::integer as avg_ticket
from public.orders
group by 1;

create view public.product_sales
with (security_invoker = true) as
select
  oi.product_id,
  oi.name,
  sum(oi.quantity)::bigint as units,
  sum(oi.price * oi.quantity)::bigint as revenue
from public.order_items oi
join public.orders o on o.id = oi.order_id
group by oi.product_id, oi.name;
