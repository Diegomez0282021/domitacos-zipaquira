-- ============================================================================
-- DomiTacos · Multi-sucursal (multi-sede)
--
-- Aplicar en el SQL Editor de Supabase después de 20261223000300
-- (pending_order_lifecycle). Conserva el ciclo de vida de pedidos pendientes
-- y añade el aislamiento por sucursal en todas las tablas, políticas y RPCs.
-- Cambios principales:
--   · Nuevas tablas public.branches y public.branch_news.
--   · branch_id en catálogo, mesas, pedidos, personal, reseñas y perfiles.
--   · Llaves primarias compuestas (branch_id, id) y (branch_id, number).
--   · RLS por sucursal para el personal operativo.
--   · RPCs con p_branch_id opcional y validación de sucursal.
--   · Datos iniciales para Zipaquirá Centro y Zipaquirá Norte.
-- ============================================================================

-- ── 1. Sucursales y novedades ────────────────────────────────────────────────
create table if not exists public.branches (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  name text not null check (char_length(btrim(name)) > 0),
  address text not null default '',
  city text not null default '',
  phone text not null default '',
  hours text not null default '',
  delivery_fee integer not null default 6000 check (delivery_fee >= 0),
  is_active boolean not null default true,
  is_new boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.branch_news (
  id uuid primary key default gen_random_uuid(),
  branch_id text references public.branches (id) on delete set null,
  title text not null check (char_length(btrim(title)) > 0),
  body text not null default '',
  badge text,
  cta_label text,
  is_active boolean not null default true,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists branch_news_branch_published_idx
  on public.branch_news (branch_id, published_at desc);

-- Sucursal existente: conserva la configuración actual del negocio.
insert into public.branches
  (id, name, address, city, phone, hours, delivery_fee, is_active, is_new, sort_order)
select
  'zipaquira-centro',
  coalesce(max(name), 'DomiTacos Zipaquirá Centro'),
  coalesce(nullif(max(address), ''), 'Calle 4 # 6-12, Centro'),
  'Zipaquirá, Cundinamarca',
  coalesce(nullif(max(phone), ''), '310 555 2214'),
  coalesce(nullif(max(hours), ''), '12:00 p.m. – 10:00 p.m.'),
  coalesce(max(delivery_fee), 6000),
  true,
  false,
  1
from public.business_settings
where id = 1
on conflict (id) do nothing;

insert into public.branches
  (id, name, address, city, phone, hours, delivery_fee, is_active, is_new, sort_order)
values
  ('zipaquira-norte', 'DomiTacos Zipaquirá Norte',
   'Carrera 9 # 12-40, Local 2', 'Zipaquirá, Cundinamarca',
   '310 555 2215', '12:00 p.m. – 10:00 p.m.', 7000, true, true, 2)
on conflict (id) do nothing;

insert into public.branch_news
  (branch_id, title, body, badge, cta_label, is_active, published_at)
select 'zipaquira-centro',
       'Tacos recién hechos en el Centro de Zipaquirá',
       'El trompo está encendido todos los días. Pide a domicilio o visítanos en Calle 4 # 6-12.',
       'Sede Centro', 'Ver menú del Centro', true, now() - interval '2 days'
where not exists (
  select 1 from public.branch_news where branch_id = 'zipaquira-centro'
);

insert into public.branch_news
  (branch_id, title, body, badge, cta_label, is_active, published_at)
select 'zipaquira-norte',
       '¡Ya abrimos en el norte de Zipaquirá!',
       'Nuestra segunda sede te espera en Carrera 9 # 12-40 con el mismo menú preparado al momento.',
       'Nueva sede', 'Ver menú del Norte', true, now() - interval '1 day'
where not exists (
  select 1 from public.branch_news where branch_id = 'zipaquira-norte'
);

drop trigger if exists branches_touch on public.branches;
create trigger branches_touch
  before update on public.branches
  for each row execute function public.touch_updated_at();

drop trigger if exists branch_news_touch on public.branch_news;
create trigger branch_news_touch
  before update on public.branch_news
  for each row execute function public.touch_updated_at();

-- ── 2. Columna branch_id en las tablas existentes ───────────────────────────
alter table public.products add column if not exists branch_id text;
update public.products set branch_id = 'zipaquira-centro' where branch_id is null;
alter table public.products alter column branch_id set default 'zipaquira-centro';
alter table public.products alter column branch_id set not null;
alter table public.products drop constraint if exists products_branch_id_fkey;
alter table public.products
  add constraint products_branch_id_fkey
  foreign key (branch_id) references public.branches (id) on delete restrict;

alter table public.product_images add column if not exists branch_id text;
update public.product_images set branch_id = 'zipaquira-centro' where branch_id is null;
alter table public.product_images alter column branch_id set default 'zipaquira-centro';
alter table public.product_images alter column branch_id set not null;

alter table public.restaurant_tables add column if not exists branch_id text;
update public.restaurant_tables set branch_id = 'zipaquira-centro' where branch_id is null;
alter table public.restaurant_tables alter column branch_id set default 'zipaquira-centro';
alter table public.restaurant_tables alter column branch_id set not null;
alter table public.restaurant_tables drop constraint if exists restaurant_tables_branch_id_fkey;
alter table public.restaurant_tables
  add constraint restaurant_tables_branch_id_fkey
  foreign key (branch_id) references public.branches (id) on delete restrict;

alter table public.orders add column if not exists branch_id text;
update public.orders set branch_id = 'zipaquira-centro' where branch_id is null;
alter table public.orders alter column branch_id set default 'zipaquira-centro';
alter table public.orders alter column branch_id set not null;
alter table public.orders drop constraint if exists orders_branch_id_fkey;
alter table public.orders
  add constraint orders_branch_id_fkey
  foreign key (branch_id) references public.branches (id) on delete restrict;

alter table public.order_items add column if not exists branch_id text;
update public.order_items oi
   set branch_id = coalesce(o.branch_id, 'zipaquira-centro')
  from public.orders o
 where o.id = oi.order_id and oi.branch_id is null;
update public.order_items set branch_id = 'zipaquira-centro' where branch_id is null;
alter table public.order_items alter column branch_id set default 'zipaquira-centro';
alter table public.order_items alter column branch_id set not null;
alter table public.order_items drop constraint if exists order_items_branch_id_fkey;
alter table public.order_items
  add constraint order_items_branch_id_fkey
  foreign key (branch_id) references public.branches (id) on delete restrict;

alter table public.staff add column if not exists branch_id text;
update public.staff set branch_id = 'zipaquira-centro' where branch_id is null;
alter table public.staff alter column branch_id set default 'zipaquira-centro';
alter table public.staff alter column branch_id set not null;
alter table public.staff drop constraint if exists staff_branch_id_fkey;
alter table public.staff
  add constraint staff_branch_id_fkey
  foreign key (branch_id) references public.branches (id) on delete restrict;

alter table public.reviews add column if not exists branch_id text;
update public.reviews set branch_id = 'zipaquira-centro' where branch_id is null;
alter table public.reviews alter column branch_id set default 'zipaquira-centro';
alter table public.reviews alter column branch_id set not null;
alter table public.reviews drop constraint if exists reviews_branch_id_fkey;
alter table public.reviews
  add constraint reviews_branch_id_fkey
  foreign key (branch_id) references public.branches (id) on delete restrict;

alter table public.profiles add column if not exists branch_id text;
alter table public.profiles drop constraint if exists profiles_branch_id_fkey;
alter table public.profiles
  add constraint profiles_branch_id_fkey
  foreign key (branch_id) references public.branches (id) on delete restrict;

update public.profiles
   set branch_id = 'zipaquira-centro'
 where branch_id is null
   and role in ('kitchen', 'mesero', 'delivery');

update public.profiles p
   set branch_id = s.branch_id
  from public.staff s
 where s.profile_id = p.id
   and p.branch_id is null
   and p.role in ('kitchen', 'mesero', 'delivery');

-- ── 3. Llaves compuestas por sucursal ───────────────────────────────────────
alter table public.order_items drop constraint if exists order_items_product_id_fkey;
alter table public.product_images drop constraint if exists product_images_product_id_fkey;
alter table public.orders drop constraint if exists orders_table_number_fkey;

alter table public.products drop constraint if exists products_pkey;
alter table public.products
  add constraint products_pkey primary key (branch_id, id);

alter table public.restaurant_tables drop constraint if exists restaurant_tables_pkey;
alter table public.restaurant_tables
  add constraint restaurant_tables_pkey primary key (branch_id, number);

alter table public.product_images
  add constraint product_images_branch_product_fkey
  foreign key (branch_id, product_id)
  references public.products (branch_id, id) on delete cascade;

alter table public.order_items
  add constraint order_items_branch_product_fkey
  foreign key (branch_id, product_id)
  references public.products (branch_id, id)
  on update cascade on delete set null (product_id);

alter table public.orders
  add constraint orders_branch_table_fkey
  foreign key (branch_id, table_number)
  references public.restaurant_tables (branch_id, number)
  on update cascade on delete restrict;

create unique index if not exists orders_branch_id_id_key
  on public.orders (branch_id, id);

-- ── 4. Catálogo, mesas, personal y reseñas de la nueva sede ──────────────────
insert into public.products
  (branch_id, id, name, description, price, category, image, badge, spicy,
   available, popular, prep_time, sort_order, created_at, updated_at)
select
  'zipaquira-norte', id, name, description, price, category, image, badge, spicy,
  case when id = 'guacamole' then false else available end,
  popular, prep_time, sort_order, created_at, updated_at
from public.products
where branch_id = 'zipaquira-centro'
on conflict (branch_id, id) do nothing;

insert into public.restaurant_tables (branch_id, number, zone, seats)
select 'zipaquira-norte', number, zone, seats
from public.restaurant_tables
where branch_id = 'zipaquira-centro'
on conflict (branch_id, number) do nothing;

insert into public.product_images
  (branch_id, product_id, image_url, storage_path, sort_order, created_at)
select 'zipaquira-norte', pi.product_id, pi.image_url, pi.storage_path,
       pi.sort_order, pi.created_at
from public.product_images pi
where pi.branch_id = 'zipaquira-centro'
  and exists (
    select 1 from public.products p
     where p.branch_id = 'zipaquira-norte' and p.id = pi.product_id
  )
  and not exists (
    select 1 from public.product_images north
     where north.branch_id = 'zipaquira-norte'
       and north.product_id = pi.product_id
  );

insert into public.staff
  (branch_id, name, role, phone, shift, status, deliveries, rating)
select 'zipaquira-norte', v.name, v.role, v.phone, v.shift,
       v.status::public.staff_status, v.deliveries, v.rating
from (values
  ('Paula Mendoza',  'Administradora', '310 555 0192', '10:00 a.m. – 8:00 p.m.', 'active', 0,   4.9),
  ('Óscar Cifuentes','Taquero',         '312 884 2210', '12:00 p.m. – 8:00 p.m.', 'active', 0,   4.9),
  ('Daniela Rincón', 'Cocina',          '320 447 9134', '12:00 p.m. – 8:00 p.m.', 'active', 0,   4.8),
  ('Julián Castro',  'Domiciliario',    '311 206 8856', '12:00 p.m. – 8:00 p.m.', 'active', 180, 4.8),
  ('Sofía Pardo',    'Mesero',          '317 880 5521', '2:00 p.m. – 10:00 p.m.', 'active', 0,   4.8)
) as v(name, role, phone, shift, status, deliveries, rating)
where not exists (
  select 1 from public.staff where branch_id = 'zipaquira-norte'
);

insert into public.reviews
  (branch_id, name, rating, comment, verified, created_at)
select 'zipaquira-norte', v.name, v.rating, v.comment, true, now() - v.age
from (values
  ('Sofía M.', 5,
   'La sede del norte quedó hermosa y los tacos llegan calientes. Ya no tengo que cruzar toda Zipaquirá.',
   interval '5 days'),
  ('Camilo T.', 5,
   'Pedí la quesabirria en la nueva sede y el consomé estaba espectacular. Atención muy rápida.',
   interval '2 days')
) as v(name, rating, comment, age)
where not exists (
  select 1 from public.reviews where branch_id = 'zipaquira-norte'
);

create index if not exists products_branch_sort_idx
  on public.products (branch_id, sort_order, name);
create index if not exists product_images_branch_product_sort_idx
  on public.product_images (branch_id, product_id, sort_order, created_at, id);
create index if not exists tables_branch_idx
  on public.restaurant_tables (branch_id);
create index if not exists orders_branch_created_at_idx
  on public.orders (branch_id, created_at desc);
create index if not exists staff_branch_idx
  on public.staff (branch_id);
create index if not exists reviews_branch_created_at_idx
  on public.reviews (branch_id, created_at desc);

-- ── 5. Sincronización y protección de sucursal en perfiles ──────────────────
create or replace function public.sync_staff_profile_branch()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.profile_id is not null then
    update public.profiles p
       set branch_id = new.branch_id
     where p.id = new.profile_id
       and p.role in ('kitchen', 'mesero', 'delivery')
       and p.branch_id is distinct from new.branch_id;
  end if;
  return new;
end;
$$;

drop trigger if exists staff_sync_profile_branch on public.staff;
create trigger staff_sync_profile_branch
  after insert or update of branch_id, profile_id on public.staff
  for each row execute function public.sync_staff_profile_branch();

create or replace function public.prevent_branch_escalation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null
     and not public.is_admin()
     and new.branch_id is distinct from old.branch_id then
    raise exception 'Solo un administrador puede cambiar la sucursal de un perfil'
      using errcode = '42501';
  end if;

  if new.role in ('admin', 'superadmin') then
    new.branch_id := null;
  elsif new.role in ('kitchen', 'mesero', 'delivery')
        and new.branch_id is null then
    new.branch_id := coalesce(old.branch_id, 'zipaquira-centro');
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_prevent_branch_escalation on public.profiles;
create trigger profiles_prevent_branch_escalation
  before update on public.profiles
  for each row execute function public.prevent_branch_escalation();

-- ── 6. Helpers RLS de sucursal ───────────────────────────────────────────────
create or replace function public.staff_branch_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.branch_id
    from public.profiles p
   where p.id = auth.uid();
$$;

create or replace function public.can_access_branch(p_branch_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin()
    or exists (
      select 1
        from public.profiles p
       where p.id = auth.uid()
         and p.role in ('kitchen', 'mesero', 'delivery')
         and p.branch_id = p_branch_id
    );
$$;

create or replace function public.resolve_branch_id(p_branch_id text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_branch_id text := nullif(btrim(coalesce(p_branch_id, '')), '');
begin
  if v_branch_id is null then
    select b.id into v_branch_id
      from public.branches b
     where b.is_active
     order by b.sort_order asc, b.id asc
     limit 1;
  else
    if not exists (
      select 1 from public.branches b
       where b.id = v_branch_id and b.is_active
    ) then
      raise exception 'La sucursal no existe o está inactiva'
        using errcode = '22023';
    end if;
  end if;

  if v_branch_id is null then
    raise exception 'No hay sucursales activas configuradas'
      using errcode = 'P0002';
  end if;

  return v_branch_id;
end;
$$;

revoke all on function public.staff_branch_id()
  from public, anon, authenticated;
grant execute on function public.staff_branch_id() to authenticated;

revoke all on function public.can_access_branch(text)
  from public, anon, authenticated;
grant execute on function public.can_access_branch(text) to anon, authenticated;

revoke all on function public.resolve_branch_id(text)
  from public, anon, authenticated;

-- ── 7. RLS por sucursal ──────────────────────────────────────────────────────
alter table public.branches enable row level security;
alter table public.branch_news enable row level security;

drop policy if exists branches_select on public.branches;
create policy branches_select on public.branches
  for select to anon, authenticated
  using (is_active or public.is_admin());

drop policy if exists branches_write on public.branches;
create policy branches_write on public.branches
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists branch_news_select on public.branch_news;
create policy branch_news_select on public.branch_news
  for select to anon, authenticated
  using (is_active or public.is_admin());

drop policy if exists branch_news_write on public.branch_news;
create policy branch_news_write on public.branch_news
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select on public.branches to anon, authenticated;
grant insert, update, delete on public.branches to authenticated;
grant select on public.branch_news to anon, authenticated;
grant insert, update, delete on public.branch_news to authenticated;

-- products
drop policy if exists products_select on public.products;
create policy products_select on public.products
  for select to anon, authenticated
  using (
    available
    or public.is_admin()
    or (public.is_staff() and public.can_access_branch(branch_id))
  );

drop policy if exists products_write on public.products;
create policy products_write on public.products
  for all to authenticated
  using (public.is_admin() and public.can_access_branch(branch_id))
  with check (public.is_admin() and public.can_access_branch(branch_id));

-- product_images
drop policy if exists product_images_select on public.product_images;
create policy product_images_select on public.product_images
  for select to anon, authenticated
  using (
    exists (
      select 1
        from public.products p
       where p.branch_id = product_images.branch_id
         and p.id = product_images.product_id
         and (
           p.available
           or public.is_admin()
           or (public.is_staff() and public.can_access_branch(p.branch_id))
         )
    )
  );

drop policy if exists product_images_write on public.product_images;
create policy product_images_write on public.product_images
  for all to authenticated
  using (public.is_admin() and public.can_access_branch(branch_id))
  with check (public.is_admin() and public.can_access_branch(branch_id));

-- restaurant_tables
drop policy if exists tables_select on public.restaurant_tables;
create policy tables_select on public.restaurant_tables
  for select to anon, authenticated
  using (true);

drop policy if exists tables_write on public.restaurant_tables;
create policy tables_write on public.restaurant_tables
  for all to authenticated
  using (public.is_admin() and public.can_access_branch(branch_id))
  with check (public.is_admin() and public.can_access_branch(branch_id));

-- orders
drop policy if exists orders_select on public.orders;
create policy orders_select on public.orders
  for select to authenticated
  using (
    (public.is_staff() and public.can_access_branch(branch_id))
    or (
      customer_id = auth.uid()
      and whatsapp_confirmed_at is not null
      and whatsapp_confirmed_by is not null
    )
  );

drop policy if exists orders_update on public.orders;
drop policy if exists orders_insert on public.orders;
drop policy if exists orders_delete on public.orders;
create policy orders_delete on public.orders
  for delete to authenticated
  using (public.is_admin() and public.can_access_branch(branch_id));

-- order_items
drop policy if exists order_items_select on public.order_items;
create policy order_items_select on public.order_items
  for select to authenticated
  using (
    exists (
      select 1
        from public.orders o
       where o.id = order_items.order_id
         and (
           (public.is_staff() and public.can_access_branch(o.branch_id))
           or (
             o.customer_id = auth.uid()
             and o.whatsapp_confirmed_at is not null
             and o.whatsapp_confirmed_by is not null
           )
         )
    )
  );

drop policy if exists order_items_insert on public.order_items;
drop policy if exists order_items_update on public.order_items;
drop policy if exists order_items_delete on public.order_items;

-- order_status_history
drop policy if exists history_select on public.order_status_history;
create policy history_select on public.order_status_history
  for select to authenticated
  using (
    exists (
      select 1
        from public.orders o
       where o.id = order_status_history.order_id
         and (
           (public.is_staff() and public.can_access_branch(o.branch_id))
           or (
             o.customer_id = auth.uid()
             and o.whatsapp_confirmed_at is not null
             and o.whatsapp_confirmed_by is not null
           )
         )
    )
  );

-- staff
drop policy if exists staff_select on public.staff;
create policy staff_select on public.staff
  for select to authenticated
  using (public.is_staff() and public.can_access_branch(branch_id));

drop policy if exists staff_write on public.staff;
create policy staff_write on public.staff
  for all to authenticated
  using (public.is_admin() and public.can_access_branch(branch_id))
  with check (public.is_admin() and public.can_access_branch(branch_id));

-- reviews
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
      (
        order_id is not null
        and exists (
          select 1
            from public.orders o
           where o.id = reviews.order_id
             and o.branch_id = reviews.branch_id
             and (
               o.customer_id = auth.uid()
               or (public.is_staff() and public.can_access_branch(o.branch_id))
             )
        )
      )
      or (
        order_id is null
        and (
          not public.is_staff()
          or public.can_access_branch(branch_id)
        )
      )
    )
  );

drop policy if exists reviews_delete on public.reviews;
create policy reviews_delete on public.reviews
  for delete to authenticated
  using (public.is_admin() and public.can_access_branch(branch_id));

-- ── 8. Trigger de portada de producto (consciente de sucursal) ──────────────
create or replace function public.sync_product_cover_image()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_branch_id text;
  target_product_id text;
  cover_url text;
begin
  if tg_op = 'DELETE' then
    target_branch_id := old.branch_id;
    target_product_id := old.product_id;
  else
    target_branch_id := new.branch_id;
    target_product_id := new.product_id;
  end if;

  select pi.image_url
    into cover_url
    from public.product_images pi
   where pi.branch_id = target_branch_id
     and pi.product_id = target_product_id
   order by pi.sort_order asc, pi.created_at asc, pi.id asc
   limit 1;

  if cover_url is not null then
    update public.products
       set image = cover_url,
           updated_at = now()
     where branch_id = target_branch_id
       and id = target_product_id
       and image is distinct from cover_url;
  end if;

  if tg_op = 'UPDATE'
     and (old.product_id is distinct from new.product_id
          or old.branch_id is distinct from new.branch_id) then
    select pi.image_url
      into cover_url
      from public.product_images pi
     where pi.branch_id = old.branch_id
       and pi.product_id = old.product_id
     order by pi.sort_order asc, pi.created_at asc, pi.id asc
     limit 1;

    if cover_url is not null then
      update public.products
         set image = cover_url,
             updated_at = now()
       where branch_id = old.branch_id
         and id = old.product_id
         and image is distinct from cover_url;
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

-- ── 9. RPCs con sucursal ─────────────────────────────────────────────────────
-- place_order: nueva firma con p_branch_id; se elimina la anterior para evitar
-- ambigüedad en PostgREST.
drop function if exists public.place_order(
  public.service_type, integer, text, text, text, text, numeric, numeric,
  public.payment_method, integer, integer, jsonb, text, text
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
  p_idempotency_key text default null,
  p_branch_id text default null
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
  v_branch_id text;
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

  v_branch_id := public.resolve_branch_id(p_branch_id);
  if v_is_staff and not public.can_access_branch(v_branch_id) then
    raise exception 'Tu perfil no tiene acceso a esta sucursal'
      using errcode = '42501';
  end if;

  select * into v_existing
    from public.orders
   where idempotency_key = v_key;

  if found then
    if v_existing.created_by is distinct from v_uid then
      raise exception 'La clave de idempotencia no pertenece a este usuario'
        using errcode = '42501';
    end if;
    if v_existing.branch_id is distinct from v_branch_id then
      raise exception 'La clave de idempotencia pertenece a otra sucursal'
        using errcode = '22023';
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

  if p_service_type = 'dine_in' then
    if p_table_number is null then
      raise exception 'El servicio en mesa requiere un número de mesa'
        using errcode = '22023';
    end if;
    if not exists (
      select 1
        from public.restaurant_tables rt
       where rt.branch_id = v_branch_id
         and rt.number = p_table_number
    ) then
      raise exception 'La mesa no pertenece a la sucursal seleccionada'
        using errcode = '22023';
    end if;
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'El pedido no tiene productos' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_quantity := coalesce((v_item ->> 'quantity')::integer, 0);
    if v_quantity <= 0 then continue; end if;

    select * into v_product
      from public.products
     where branch_id = v_branch_id
       and id = (v_item ->> 'product_id');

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
    select b.delivery_fee into v_delivery_fee
      from public.branches b
     where b.id = v_branch_id;
  end if;

  insert into public.orders (
    branch_id, service_type, table_number, customer_id, created_by,
    idempotency_key, customer_name, phone,
    address, address_notes, address_latitude, address_longitude,
    payment_method, subtotal, delivery_fee, total, tip, eta_minutes, waiter
  ) values (
    v_branch_id,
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
    if v_existing.branch_id is distinct from v_branch_id then
      raise exception 'La clave de idempotencia pertenece a otra sucursal'
        using errcode = '22023';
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
    (branch_id, order_id, product_id, name, price, quantity, notes, image)
  select
    v_order.branch_id,
    v_order.id,
    (entry ->> 'product_id'),
    (entry ->> 'name'),
    (entry ->> 'price')::integer,
    (entry ->> 'quantity')::integer,
    coalesce(entry ->> 'notes', ''),
    coalesce(entry ->> 'image', '')
  from jsonb_array_elements(v_items) as entry;

  return jsonb_build_object('order', to_jsonb(v_order), 'items', v_items);
end;
$$;

-- update_order_status con validación de sucursal
drop function if exists public.update_order_status(
  uuid, public.order_status, text, timestamptz, integer
);

create or replace function public.update_order_status(
  p_order_id uuid,
  p_status public.order_status,
  p_courier text default null,
  p_paid_at timestamptz default null,
  p_expected_version integer default null,
  p_branch_id text default null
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

  select * into v_order
    from public.orders
   where id = p_order_id
   for update;

  if not found then
    raise exception 'No se encontró el pedido'
      using errcode = 'P0002';
  end if;

  if p_branch_id is not null
     and nullif(btrim(p_branch_id), '') is not null
     and v_order.branch_id <> btrim(p_branch_id) then
    raise exception 'El pedido pertenece a otra sucursal'
      using errcode = '42501';
  end if;

  if not public.can_access_branch(v_order.branch_id) then
    raise exception 'Tu perfil no tiene acceso a la sucursal de este pedido'
      using errcode = '42501';
  end if;

  if p_courier is not null and v_order.service_type <> 'delivery' then
    raise exception 'Solo los pedidos a domicilio tienen domiciliario'
      using errcode = '22023';
  end if;

  if p_paid_at is not null and p_status <> 'delivered' then
    raise exception 'Solo un pedido entregado puede registrarse como pagado aquí'
      using errcode = '22023';
  end if;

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

-- get_my_pending_order con sucursal
drop function if exists public.get_my_pending_order();

create or replace function public.get_my_pending_order(
  p_branch_id text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_branch_id text;
  v_order public.orders;
  v_items jsonb;
begin
  if v_uid is null then
    return null;
  end if;

  v_branch_id := public.resolve_branch_id(p_branch_id);

  select * into v_order
    from public.orders o
   where o.customer_id = v_uid
     and o.branch_id = v_branch_id
     and o.status <> 'delivered'
     and (
       o.whatsapp_confirmed_by is not null
       or o.confirmation_expires_at is null
       or o.confirmation_expires_at > now()
     )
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

-- confirm_order_whatsapp: valida sucursal del pedido y permite superadmin
create or replace function public.confirm_order_whatsapp(p_order_id uuid)
returns table (
  whatsapp_confirmed_at timestamptz,
  whatsapp_confirmed_by uuid
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders;
  v_confirmed_at timestamptz;
  v_confirmed_by uuid;
  v_expires_at timestamptz;
begin
  if auth.uid() is null
     or public.my_role() not in ('admin', 'superadmin', 'mesero', 'delivery') then
    raise exception 'No tienes permiso para validar pedidos por WhatsApp'
      using errcode = '42501';
  end if;

  select * into v_order
    from public.orders o
   where o.id = p_order_id
   for update;

  if not found then
    raise exception 'No se encontró el pedido'
      using errcode = 'P0002';
  end if;

  if not public.can_access_branch(v_order.branch_id) then
    raise exception 'Tu perfil no tiene acceso a la sucursal de este pedido'
      using errcode = '42501';
  end if;

  v_confirmed_at := v_order.whatsapp_confirmed_at;
  v_confirmed_by := v_order.whatsapp_confirmed_by;
  v_expires_at := v_order.confirmation_expires_at;

  if v_confirmed_by is null
     and v_expires_at is not null
     and v_expires_at <= now() then
    raise exception 'El pedido expiró. Pídele al cliente que lo cree de nuevo.'
      using errcode = '23514';
  end if;

  if v_confirmed_by is null then
    update public.orders o
       set whatsapp_confirmed_at = now(),
           whatsapp_confirmed_by = auth.uid()
     where o.id = p_order_id
     returning o.whatsapp_confirmed_at, o.whatsapp_confirmed_by
          into v_confirmed_at, v_confirmed_by;
  end if;

  return query select v_confirmed_at, v_confirmed_by;
end;
$$;

-- pay_table / pay_order / release_table / reopen_table con sucursal
drop function if exists public.pay_table(integer, public.payment_method);
drop function if exists public.pay_order(uuid, public.payment_method);
drop function if exists public.release_table(integer);
drop function if exists public.reopen_table(integer);

create or replace function public.pay_table(
  p_table_number integer,
  p_method public.payment_method,
  p_branch_id text default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_branch_id text;
  v_total integer := 0;
begin
  if not public.can_operate_tables() then
    raise exception 'Solo un mesero o administrador puede cobrar'
      using errcode = '42501';
  end if;

  v_branch_id := public.resolve_branch_id(p_branch_id);
  if not public.can_access_branch(v_branch_id) then
    raise exception 'Tu perfil no tiene acceso a esta sucursal'
      using errcode = '42501';
  end if;

  with paid as (
    update public.orders
       set paid_at = now(),
           payment_method = p_method
     where branch_id = v_branch_id
       and service_type = 'dine_in'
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
  p_method public.payment_method,
  p_branch_id text default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_branch_id text;
  v_total integer := 0;
begin
  if not public.can_operate_tables() then
    raise exception 'Solo un mesero o administrador puede cobrar'
      using errcode = '42501';
  end if;

  select o.branch_id into v_branch_id
    from public.orders o
   where o.id = p_order_id
   for update;

  if not found then
    return 0;
  end if;

  if p_branch_id is not null
     and nullif(btrim(p_branch_id), '') is not null
     and v_branch_id <> btrim(p_branch_id) then
    raise exception 'El pedido pertenece a otra sucursal'
      using errcode = '42501';
  end if;

  if not public.can_access_branch(v_branch_id) then
    raise exception 'Tu perfil no tiene acceso a la sucursal de este pedido'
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

create or replace function public.release_table(
  p_table_number integer,
  p_branch_id text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_branch_id text;
  v_open integer := 0;
  v_blocked integer := 0;
begin
  if not public.can_operate_tables() then
    raise exception 'Solo un mesero o administrador puede liberar mesas'
      using errcode = '42501';
  end if;

  v_branch_id := public.resolve_branch_id(p_branch_id);
  if not public.can_access_branch(v_branch_id) then
    raise exception 'Tu perfil no tiene acceso a esta sucursal'
      using errcode = '42501';
  end if;

  select count(*) into v_open
    from public.orders
   where branch_id = v_branch_id
     and service_type = 'dine_in'
     and table_number = p_table_number
     and table_released_at is null;

  if v_open = 0 then
    return false;
  end if;

  select count(*) into v_blocked
    from public.orders
   where branch_id = v_branch_id
     and service_type = 'dine_in'
     and table_number = p_table_number
     and table_released_at is null
     and (status <> 'delivered' or paid_at is null);

  if v_blocked > 0 then
    return false;
  end if;

  update public.orders
     set table_released_at = now()
   where branch_id = v_branch_id
     and service_type = 'dine_in'
     and table_number = p_table_number
     and table_released_at is null;

  return true;
end;
$$;

create or replace function public.reopen_table(
  p_table_number integer,
  p_branch_id text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_branch_id text;
  v_count integer := 0;
begin
  if not public.can_operate_tables() then
    raise exception 'Solo un mesero o administrador puede reabrir mesas'
      using errcode = '42501';
  end if;

  v_branch_id := public.resolve_branch_id(p_branch_id);
  if not public.can_access_branch(v_branch_id) then
    raise exception 'Tu perfil no tiene acceso a esta sucursal'
      using errcode = '42501';
  end if;

  update public.orders
     set paid_at = null
   where branch_id = v_branch_id
     and service_type = 'dine_in'
     and table_number = p_table_number
     and table_released_at is null
     and paid_at is not null;

  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;

-- replace_product_images con sucursal
drop function if exists public.replace_product_images(text, jsonb);

create or replace function public.replace_product_images(
  p_product_id text,
  p_images jsonb,
  p_branch_id text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_branch_id text;
  cover_url text;
begin
  v_branch_id := public.resolve_branch_id(p_branch_id);

  if not public.is_admin() or not public.can_access_branch(v_branch_id) then
    raise exception 'Solo un administrador puede administrar las fotos del producto'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.products
     where branch_id = v_branch_id and id = p_product_id
  ) then
    raise exception 'El producto no existe'
      using errcode = 'P0002';
  end if;

  if p_images is null or jsonb_typeof(p_images) <> 'array' then
    raise exception 'Las imágenes deben enviarse como una lista'
      using errcode = '22023';
  end if;

  if jsonb_array_length(p_images) = 0 then
    raise exception 'El producto necesita al menos una fotografía'
      using errcode = '23514';
  end if;

  if exists (
    select 1
      from jsonb_array_elements(p_images) item
     where btrim(coalesce(item->>'image_url', '')) = ''
  ) then
    raise exception 'Cada fotografía necesita una URL válida'
      using errcode = '23514';
  end if;

  delete from public.product_images
   where branch_id = v_branch_id and product_id = p_product_id;

  insert into public.product_images
    (branch_id, product_id, image_url, storage_path, sort_order)
  select v_branch_id,
         p_product_id,
         btrim(item->>'image_url'),
         nullif(btrim(coalesce(item->>'storage_path', '')), ''),
         (ord - 1)::integer
    from jsonb_array_elements(p_images) with ordinality as t(item, ord)
   order by ord;

  select pi.image_url
    into cover_url
    from public.product_images pi
   where pi.branch_id = v_branch_id
     and pi.product_id = p_product_id
   order by pi.sort_order asc, pi.created_at asc, pi.id asc
   limit 1;

  update public.products
     set image = cover_url,
         updated_at = now()
   where branch_id = v_branch_id
     and id = p_product_id;
end;
$$;

-- remove_staff_member con sucursal
drop function if exists public.remove_staff_member(uuid);

create or replace function public.remove_staff_member(
  p_staff_id uuid,
  p_branch_id text default null
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_branch_id text;
  v_profile_id uuid;
  v_staff_branch text;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Solo un administrador puede retirar integrantes del equipo'
      using errcode = '42501';
  end if;

  v_branch_id := public.resolve_branch_id(p_branch_id);

  select s.profile_id, s.branch_id
    into v_profile_id, v_staff_branch
    from public.staff s
   where s.id = p_staff_id
   for update of s;

  if not found then
    return false;
  end if;

  if v_staff_branch <> v_branch_id then
    raise exception 'El integrante pertenece a otra sucursal'
      using errcode = '42501';
  end if;

  if not public.can_access_branch(v_staff_branch) then
    raise exception 'Tu perfil no tiene acceso a esta sucursal'
      using errcode = '42501';
  end if;

  if v_profile_id is not null then
    update public.profiles
       set role = 'client',
           branch_id = null
     where id = v_profile_id
       and role <> 'client';
  end if;

  delete from public.staff where id = p_staff_id;
  return true;
end;
$$;

-- start_mesero_shift: asegura que la ficha y el perfil compartan sucursal
create or replace function public.start_mesero_shift()
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff_id uuid;
  v_profile_branch text;
begin
  if auth.uid() is null or public.my_role() <> 'mesero' then
    raise exception 'Solo un mesero autenticado puede iniciar su turno'
      using errcode = '42501';
  end if;

  select p.branch_id into v_profile_branch
    from public.profiles p
   where p.id = auth.uid();

  select s.id
    into v_staff_id
    from public.staff s
   where s.profile_id = auth.uid()
     and s.role = 'Mesero'
     and (v_profile_branch is null or s.branch_id = v_profile_branch)
   for update;

  if not found then
    return false;
  end if;

  update public.staff s
     set status = 'active'
   where s.id = v_staff_id
     and s.profile_id = auth.uid()
     and s.role = 'Mesero';

  return found;
end;
$$;

-- ── 10. Permisos de ejecución ────────────────────────────────────────────────
revoke all on function public.place_order(
  public.service_type, integer, text, text, text, text, numeric, numeric,
  public.payment_method, integer, integer, jsonb, text, text, text
) from public, anon, authenticated;
grant execute on function public.place_order(
  public.service_type, integer, text, text, text, text, numeric, numeric,
  public.payment_method, integer, integer, jsonb, text, text, text
) to authenticated;

revoke all on function public.update_order_status(
  uuid, public.order_status, text, timestamptz, integer, text
) from public, anon, authenticated;
grant execute on function public.update_order_status(
  uuid, public.order_status, text, timestamptz, integer, text
) to authenticated;

revoke all on function public.get_my_pending_order(text)
  from public, anon, authenticated;
grant execute on function public.get_my_pending_order(text)
  to authenticated;

revoke all on function public.pay_table(integer, public.payment_method, text)
  from public, anon, authenticated;
grant execute on function public.pay_table(integer, public.payment_method, text)
  to authenticated;

revoke all on function public.pay_order(uuid, public.payment_method, text)
  from public, anon, authenticated;
grant execute on function public.pay_order(uuid, public.payment_method, text)
  to authenticated;

revoke all on function public.release_table(integer, text)
  from public, anon, authenticated;
grant execute on function public.release_table(integer, text)
  to authenticated;

revoke all on function public.reopen_table(integer, text)
  from public, anon, authenticated;
grant execute on function public.reopen_table(integer, text)
  to authenticated;

revoke all on function public.replace_product_images(text, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.replace_product_images(text, jsonb, text)
  to authenticated;

revoke all on function public.remove_staff_member(uuid, text)
  from public, anon, authenticated;
grant execute on function public.remove_staff_member(uuid, text)
  to authenticated;

revoke all on function public.confirm_order_whatsapp(uuid)
  from public, anon, authenticated;
grant execute on function public.confirm_order_whatsapp(uuid)
  to authenticated;

revoke all on function public.start_mesero_shift()
  from public, anon, authenticated;
grant execute on function public.start_mesero_shift()
  to authenticated;

revoke all on function public.sync_product_cover_image()
  from public, anon, authenticated;
revoke all on function public.sync_staff_profile_branch()
  from public, anon, authenticated;
revoke all on function public.prevent_branch_escalation()
  from public, anon, authenticated;

-- ── 11. Realtime ─────────────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.branches;
exception when duplicate_object then null;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.branch_news;
exception when duplicate_object then null;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.product_images;
exception when duplicate_object then null;
end;
$$;
