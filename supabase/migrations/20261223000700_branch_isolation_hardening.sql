-- ============================================================================
-- DomiTacos · Blindaje de integridad y rendimiento multi-sucursal
--
-- Debe aplicarse después de:
--   20261223000300_pending_order_lifecycle.sql
--   20261223000400_multi_branch.sql
--   20261223000500_all_staff_branch_access.sql
--   20261223000600_lock_operational_branch.sql
--
-- Objetivos:
--   1. Impedir que una línea de pedido, un pedido o una reseña mezclen sedes.
--   2. Bloquear el cambio de sucursal de un pedido ya creado.
--   3. Acelerar las consultas por sede (pedidos, mesas, equipo y novedades).
--   4. Asegurar que Realtime reciba filtros y borrados por sucursal.
-- ============================================================================

-- ── 1. Invariantes de sucursal entre tablas relacionadas ────────────────────

-- Un pedido no puede cambiar de sucursal después de creado: sus ítems,
-- historial, pagos y mesa quedarían apuntando a otra sede.
create or replace function public.prevent_order_branch_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.branch_id is distinct from old.branch_id then
    raise exception 'La sucursal de un pedido no se puede cambiar'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists orders_branch_immutable on public.orders;
create trigger orders_branch_immutable
  before update of branch_id on public.orders
  for each row execute function public.prevent_order_branch_change();

-- Cada línea hereda la sucursal de su pedido y no puede pertenecer a otra.
create or replace function public.enforce_order_item_branch()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order_branch text;
begin
  select o.branch_id into v_order_branch
    from public.orders o
   where o.id = new.order_id;

  if not found then
    raise exception 'El pedido de la línea no existe'
      using errcode = 'P0002';
  end if;

  if new.branch_id is null then
    new.branch_id := v_order_branch;
  end if;

  if new.branch_id is distinct from v_order_branch then
    raise exception 'La línea del pedido debe pertenecer a la sucursal del pedido'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists order_items_branch_guard on public.order_items;
create trigger order_items_branch_guard
  before insert or update of branch_id, order_id on public.order_items
  for each row execute function public.enforce_order_item_branch();

-- Una reseña asociada a un pedido debe quedar en la sucursal de ese pedido.
create or replace function public.enforce_review_branch()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order_branch text;
begin
  if new.order_id is not null then
    select o.branch_id into v_order_branch
      from public.orders o
     where o.id = new.order_id;

    if not found then
      raise exception 'El pedido de la reseña no existe'
        using errcode = 'P0002';
    end if;

    if new.branch_id is null then
      new.branch_id := v_order_branch;
    end if;

    if new.branch_id is distinct from v_order_branch then
      raise exception 'La reseña debe pertenecer a la sucursal del pedido'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists reviews_branch_guard on public.reviews;
create trigger reviews_branch_guard
  before insert or update of branch_id, order_id on public.reviews
  for each row execute function public.enforce_review_branch();

-- ── 2. Índices compuestos por sucursal para consultas concurrentes ──────────

create index if not exists orders_branch_status_created_idx
  on public.orders (branch_id, status, created_at desc);
create index if not exists orders_branch_customer_created_idx
  on public.orders (branch_id, customer_id, created_at desc)
  where customer_id is not null;
create index if not exists orders_branch_table_open_idx
  on public.orders (branch_id, table_number)
  where service_type = 'dine_in' and table_released_at is null;
create index if not exists orders_branch_paid_created_idx
  on public.orders (branch_id, paid_at desc)
  where paid_at is not null;
create index if not exists order_items_branch_order_idx
  on public.order_items (branch_id, order_id);
create index if not exists reviews_branch_order_idx
  on public.reviews (branch_id, order_id)
  where order_id is not null;
create index if not exists reviews_branch_active_idx
  on public.reviews (branch_id, created_at desc);
create index if not exists staff_branch_role_idx
  on public.staff (branch_id, role);
create index if not exists profiles_branch_role_idx
  on public.profiles (branch_id, role)
  where branch_id is not null;
create index if not exists branch_news_branch_active_published_idx
  on public.branch_news (branch_id, is_active, published_at desc);

-- ── 3. Realtime: publicación y borrados filtrados por sucursal ──────────────

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end;
$$;

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'branches',
    'branch_news',
    'products',
    'product_images',
    'restaurant_tables',
    'orders',
    'order_items',
    'order_status_history',
    'reviews',
    'staff'
  ]
  loop
    begin
      execute format(
        'alter publication supabase_realtime add table public.%I',
        v_table
      );
    exception
      when duplicate_object then null;
      when others then
        if sqlerrm not like '%already member of publication%' then
          raise;
        end if;
    end;
  end loop;
end;
$$;

-- Con replica identity full, los eventos DELETE llevan branch_id y pueden
-- filtrarse sin despertar a las demás sedes.
alter table public.orders replica identity full;
alter table public.order_items replica identity full;
alter table public.products replica identity full;
alter table public.reviews replica identity full;
alter table public.staff replica identity full;
alter table public.branch_news replica identity full;

-- ── 4. Vistas de reportes separadas por sucursal ────────────────────────────

create or replace view public.daily_sales
with (security_invoker = true) as
select
  (o.created_at at time zone 'America/Bogota')::date as day,
  count(*)::integer as orders,
  sum(o.total)::bigint as revenue,
  round(avg(o.total))::integer as avg_ticket,
  o.branch_id
from public.orders o
group by o.branch_id, (o.created_at at time zone 'America/Bogota')::date;

create or replace view public.product_sales
with (security_invoker = true) as
select
  oi.product_id,
  oi.name,
  sum(oi.quantity)::bigint as units,
  sum(oi.price * oi.quantity)::bigint as revenue,
  oi.branch_id
from public.order_items oi
join public.orders o on o.id = oi.order_id
group by oi.branch_id, oi.product_id, oi.name;

-- ── 5. Permisos ─────────────────────────────────────────────────────────────

revoke all on function public.prevent_order_branch_change()
  from public, anon, authenticated;
revoke all on function public.enforce_order_item_branch()
  from public, anon, authenticated;
revoke all on function public.enforce_review_branch()
  from public, anon, authenticated;
