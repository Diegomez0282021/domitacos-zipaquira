-- ============================================================================
-- DomiTacos · Seguridad (Row Level Security)
--
-- Modelo asumido:
--   · El personal inicia sesión con email/contraseña (o magic link).
--   · El cliente usa "anonymous sign-in" de Supabase: obtiene un auth.uid()
--     sin crear cuenta, suficiente para ver y seguir SU pedido.
--   · El frontend solo usa la llave "anon". La llave "service_role" nunca
--     sale del servidor.
--
-- Aplicar después de 20261204000100_init.sql:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
--     -f supabase/migrations/20261204000200_rls.sql
-- ============================================================================

-- ── Helpers ─────────────────────────────────────────────────────────────────
-- SECURITY DEFINER evita recursión: consultan profiles sin volver a pasar
-- por las políticas de profiles.
create or replace function public.my_role()
returns public.app_role
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select p.role from public.profiles p where p.id = auth.uid()),
    'client'::public.app_role
  );
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.my_role() in ('admin', 'kitchen', 'mesero', 'delivery', 'superadmin');
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.my_role() in ('admin', 'superadmin');
$$;

-- Un usuario solo puede cambiar su rol si es admin.
create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'Solo un administrador puede cambiar roles';
  end if;
  return new;
end;
$$;

create trigger profiles_prevent_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_role_escalation();

-- ── RLS por tabla ───────────────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.restaurant_tables enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.staff enable row level security;
alter table public.business_settings enable row level security;
alter table public.order_status_history enable row level security;

-- profiles ------------------------------------------------------------------
create policy profiles_select_self on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_staff());

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy profiles_admin_update on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- products ------------------------------------------------------------------
create policy products_select on public.products
  for select to anon, authenticated
  using (available or public.is_staff());

create policy products_write on public.products
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- restaurant_tables ---------------------------------------------------------
create policy tables_select on public.restaurant_tables
  for select to anon, authenticated
  using (true);

create policy tables_write on public.restaurant_tables
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- orders --------------------------------------------------------------------
create policy orders_select on public.orders
  for select to authenticated
  using (public.is_staff() or customer_id = auth.uid());

create policy orders_insert on public.orders
  for insert to authenticated
  with check (public.is_staff() or customer_id = auth.uid());

create policy orders_update on public.orders
  for update to authenticated
  using (public.is_staff())
  with check (public.is_staff());

create policy orders_delete on public.orders
  for delete to authenticated
  using (public.is_admin());

-- order_items ---------------------------------------------------------------
create policy order_items_select on public.order_items
  for select to authenticated
  using (
    exists (
      select 1
      from public.orders o
      where o.id = order_items.order_id
        and (public.is_staff() or o.customer_id = auth.uid())
    )
  );

create policy order_items_insert on public.order_items
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.orders o
      where o.id = order_items.order_id
        and (public.is_staff() or o.customer_id = auth.uid())
    )
  );

create policy order_items_update on public.order_items
  for update to authenticated
  using (public.is_staff())
  with check (public.is_staff());

create policy order_items_delete on public.order_items
  for delete to authenticated
  using (public.is_staff());

-- staff ---------------------------------------------------------------------
create policy staff_select on public.staff
  for select to authenticated
  using (public.is_staff());

create policy staff_write on public.staff
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- business_settings ---------------------------------------------------------
create policy settings_select on public.business_settings
  for select to anon, authenticated
  using (true);

create policy settings_write on public.business_settings
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- order_status_history ------------------------------------------------------
create policy history_select on public.order_status_history
  for select to authenticated
  using (
    public.is_staff()
    or exists (
      select 1
      from public.orders o
      where o.id = order_status_history.order_id
        and o.customer_id = auth.uid()
    )
  );

-- ── Permisos ────────────────────────────────────────────────────────────────
grant usage on schema public to anon, authenticated;

grant select on public.products to anon, authenticated;
grant select on public.restaurant_tables to anon, authenticated;
grant select on public.business_settings to anon, authenticated;

grant select on public.profiles to authenticated;
grant update on public.profiles to authenticated;

grant select, insert, update on public.orders to authenticated;
grant select, insert, update, delete on public.order_items to authenticated;
grant select on public.staff to authenticated;
grant select on public.order_status_history to authenticated;

grant select on public.daily_sales, public.product_sales to authenticated;

grant usage, select on sequence public.order_code_seq to authenticated;
grant usage, select on all sequences in schema public to authenticated;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
