-- ============================================================================
-- DomiTacos · Menú compartido entre sedes + productos adicionales por sede
--
-- · La sede de Calle 4 # 6-12 pasa a llamarse "DomiTacos Sede Principal".
-- · Los productos del menú principal (is_shared = true) se sincronizan en
--   todas las sedes, incluidas sus fotos y portada.
-- · La disponibilidad (agotado) sigue siendo independiente por sede.
-- · Un producto adicional (is_shared = false) vive solo en su sede.
--
-- Aplicar en el SQL Editor de Supabase después de 20261230000100.
-- Es idempotente: se puede volver a ejecutar sin duplicar filas.
-- ============================================================================

-- ── 1. Nombre de la sede principal ───────────────────────────────────────────
update public.branches
   set name = 'DomiTacos Sede Principal'
 where (id = 'zipaquira-centro' or address ilike 'Calle 4 # 6-12%')
   and name is distinct from 'DomiTacos Sede Principal';

-- ── 2. Columna is_shared en productos ───────────────────────────────────────
alter table public.products
  add column if not exists is_shared boolean not null default true;

-- ── 3. Normalizar datos existentes ──────────────────────────────────────────
-- Todos los productos de la sede principal son parte del menú compartido.
update public.products
   set is_shared = true
 where branch_id = 'zipaquira-centro';

-- Copias en otras sedes con el mismo id que la principal: compartidas.
update public.products p
   set is_shared = true
 where p.branch_id <> 'zipaquira-centro'
   and exists (
     select 1 from public.products m
      where m.branch_id = 'zipaquira-centro'
        and m.id = p.id
   );

-- Productos que solo existen en otra sede: se conservan como adicionales.
update public.products p
   set is_shared = false
 where p.branch_id <> 'zipaquira-centro'
   and not exists (
     select 1 from public.products m
      where m.branch_id = 'zipaquira-centro'
        and m.id = p.id
   );

-- Crear en todas las sedes los productos compartidos que falten.
insert into public.products
  (branch_id, id, name, description, price, category, image, badge, spicy,
   available, popular, prep_time, sort_order, is_shared, created_at, updated_at)
select
  b.id, m.id, m.name, m.description, m.price, m.category, m.image, m.badge,
  m.spicy, m.available, m.popular, m.prep_time, m.sort_order, true,
  m.created_at, now()
from public.branches b
cross join public.products m
where m.branch_id = 'zipaquira-centro'
  and m.is_shared
  and b.id <> 'zipaquira-centro'
  and not exists (
    select 1 from public.products x
     where x.branch_id = b.id and x.id = m.id
  )
on conflict (branch_id, id) do nothing;

-- Sincronizar contenido de la sede principal hacia las demás sedes.
-- La disponibilidad de cada sede se respeta.
update public.products target
   set name = m.name,
       description = m.description,
       price = m.price,
       category = m.category,
       image = m.image,
       badge = m.badge,
       spicy = m.spicy,
       popular = m.popular,
       prep_time = m.prep_time,
       sort_order = m.sort_order,
       is_shared = true,
       updated_at = now()
  from public.products m, public.branches b
 where m.branch_id = 'zipaquira-centro'
   and m.is_shared
   and b.id = target.branch_id
   and b.id <> 'zipaquira-centro'
   and target.id = m.id;

-- Si un producto principal aún no tiene galería, usar su portada actual.
insert into public.product_images
  (branch_id, product_id, image_url, storage_path, sort_order)
select m.branch_id, m.id, m.image, null, 0
from public.products m
where m.branch_id = 'zipaquira-centro'
  and m.is_shared
  and btrim(coalesce(m.image, '')) <> ''
  and not exists (
    select 1 from public.product_images pi
     where pi.branch_id = m.branch_id and pi.product_id = m.id
  );

-- Copiar la galería de la sede principal a todas las sedes.
delete from public.product_images pi
using public.products p
where pi.product_id = p.id
  and pi.branch_id = p.branch_id
  and p.branch_id <> 'zipaquira-centro'
  and p.is_shared
  and exists (
    select 1 from public.products m
     where m.branch_id = 'zipaquira-centro'
       and m.id = p.id
       and m.is_shared
  );

insert into public.product_images
  (branch_id, product_id, image_url, storage_path, sort_order, created_at)
select
  b.id, pi.product_id, pi.image_url, pi.storage_path, pi.sort_order, pi.created_at
from public.product_images pi
join public.branches b on b.id <> 'zipaquira-centro'
where pi.branch_id = 'zipaquira-centro'
  and exists (
    select 1 from public.products p
     where p.branch_id = b.id
       and p.id = pi.product_id
       and p.is_shared
  );

-- Portada actualizada en todas las sedes compartidas.
update public.products target
   set image = coalesce(
         (
           select pi.image_url
             from public.product_images pi
            where pi.branch_id = 'zipaquira-centro'
              and pi.product_id = target.id
            order by pi.sort_order asc, pi.created_at asc, pi.id asc
            limit 1
         ),
         m.image
       ),
       updated_at = now()
  from public.products m
 where m.branch_id = 'zipaquira-centro'
   and m.is_shared
   and m.id = target.id
   and target.branch_id <> 'zipaquira-centro'
   and target.is_shared
   and target.image is distinct from coalesce(
         (
           select pi.image_url
             from public.product_images pi
            where pi.branch_id = 'zipaquira-centro'
              and pi.product_id = target.id
            order by pi.sort_order asc, pi.created_at asc, pi.id asc
            limit 1
         ),
         m.image
       );

-- ── 4. Sincronización automática de productos compartidos ───────────────────

-- Copia la galería de una sede origen a todas las sedes donde el producto
-- compartido tenga copia. Se usa desde los triggers; no llamar desde el cliente.
create or replace function public.sync_shared_product_images(
  p_product_id text,
  p_source_branch text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_has_images boolean;
  v_cover text;
begin
  if not exists (
    select 1
      from public.products p
     where p.id = p_product_id
       and p.branch_id = p_source_branch
       and p.is_shared
  ) then
    return;
  end if;

  select exists (
    select 1
      from public.product_images pi
     where pi.product_id = p_product_id
       and pi.branch_id = p_source_branch
  ) into v_has_images;

  if not v_has_images then
    return;
  end if;

  delete from public.product_images pi
   using public.products p
   where pi.product_id = p.id
     and pi.branch_id = p.branch_id
     and p.id = p_product_id
     and p.branch_id <> p_source_branch
     and p.is_shared;

  insert into public.product_images
    (branch_id, product_id, image_url, storage_path, sort_order, created_at)
  select
    p.branch_id, src.product_id, src.image_url, src.storage_path,
    src.sort_order, src.created_at
  from public.products p
  cross join public.product_images src
  where p.id = p_product_id
    and p.branch_id <> p_source_branch
    and p.is_shared
    and src.branch_id = p_source_branch
    and src.product_id = p_product_id;

  select pi.image_url
    into v_cover
    from public.product_images pi
   where pi.branch_id = p_source_branch
     and pi.product_id = p_product_id
   order by pi.sort_order asc, pi.created_at asc, pi.id asc
   limit 1;

  if v_cover is not null then
    update public.products p
       set image = v_cover,
           updated_at = now()
     where p.id = p_product_id
       and p.is_shared
       and p.image is distinct from v_cover;
  end if;
end;
$$;

revoke all on function public.sync_shared_product_images(text, text)
  from public, anon, authenticated;

-- Trigger en products: mantiene copias y portada en todas las sedes.
create or replace function public.sync_shared_product_row()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Evita bucles cuando el trigger actualiza las copias de otras sedes.
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if coalesce(old.is_shared, false) then
      delete from public.products p
       where p.id = old.id
         and p.branch_id <> old.branch_id
         and p.is_shared;
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if coalesce(new.is_shared, true) then
      insert into public.products
        (branch_id, id, name, description, price, category, image, badge, spicy,
         available, popular, prep_time, sort_order, is_shared, created_at, updated_at)
      select
        b.id, new.id, new.name, new.description, new.price, new.category,
        new.image, new.badge, new.spicy, new.available, new.popular,
        new.prep_time, new.sort_order, true, new.created_at, new.updated_at
      from public.branches b
      where b.id <> new.branch_id
      on conflict (branch_id, id) do update
      set name = excluded.name,
          description = excluded.description,
          price = excluded.price,
          category = excluded.category,
          image = excluded.image,
          badge = excluded.badge,
          spicy = excluded.spicy,
          popular = excluded.popular,
          prep_time = excluded.prep_time,
          sort_order = excluded.sort_order,
          is_shared = true,
          updated_at = now();

      perform public.sync_shared_product_images(new.id, new.branch_id);
    end if;
    return new;
  end if;

  -- UPDATE: compartido -> adicional solo para esta sede.
  if coalesce(old.is_shared, true) and not coalesce(new.is_shared, true) then
    delete from public.products p
     where p.id = new.id
       and p.branch_id <> new.branch_id
       and p.is_shared;
    return new;
  end if;

  -- UPDATE: adicional -> compartido en todas las sedes.
  if not coalesce(old.is_shared, true) and coalesce(new.is_shared, true) then
    insert into public.products
      (branch_id, id, name, description, price, category, image, badge, spicy,
       available, popular, prep_time, sort_order, is_shared, created_at, updated_at)
    select
      b.id, new.id, new.name, new.description, new.price, new.category,
      new.image, new.badge, new.spicy, new.available, new.popular,
      new.prep_time, new.sort_order, true, new.created_at, new.updated_at
    from public.branches b
    where b.id <> new.branch_id
    on conflict (branch_id, id) do update
    set name = excluded.name,
        description = excluded.description,
        price = excluded.price,
        category = excluded.category,
        image = excluded.image,
        badge = excluded.badge,
        spicy = excluded.spicy,
        popular = excluded.popular,
        prep_time = excluded.prep_time,
        sort_order = excluded.sort_order,
        is_shared = true,
        updated_at = now();

    perform public.sync_shared_product_images(new.id, new.branch_id);
    return new;
  end if;

  -- UPDATE de producto compartido: propagar solo campos del menú.
  -- La disponibilidad (available) es independiente en cada sede.
  if coalesce(new.is_shared, true)
     and (
       old.name is distinct from new.name
       or old.description is distinct from new.description
       or old.price is distinct from new.price
       or old.category is distinct from new.category
       or old.image is distinct from new.image
       or old.badge is distinct from new.badge
       or old.spicy is distinct from new.spicy
       or old.popular is distinct from new.popular
       or old.prep_time is distinct from new.prep_time
       or old.sort_order is distinct from new.sort_order
     ) then
    update public.products p
       set name = new.name,
           description = new.description,
           price = new.price,
           category = new.category,
           image = new.image,
           badge = new.badge,
           spicy = new.spicy,
           popular = new.popular,
           prep_time = new.prep_time,
           sort_order = new.sort_order,
           updated_at = now()
     where p.id = new.id
       and p.branch_id <> new.branch_id
       and p.is_shared;
  end if;

  return new;
end;
$$;

revoke all on function public.sync_shared_product_row()
  from public, anon, authenticated;

drop trigger if exists products_sync_shared on public.products;
create trigger products_sync_shared
after insert or update or delete on public.products
for each row execute function public.sync_shared_product_row();

-- Trigger en product_images: replica la galería de productos compartidos.
create or replace function public.sync_shared_product_images_trigger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_product_id text;
  v_branch_id text;
  v_is_shared boolean;
begin
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    v_product_id := old.product_id;
    v_branch_id := old.branch_id;
  else
    v_product_id := new.product_id;
    v_branch_id := new.branch_id;
  end if;

  select p.is_shared
    into v_is_shared
    from public.products p
   where p.branch_id = v_branch_id
     and p.id = v_product_id;

  if coalesce(v_is_shared, false) then
    perform public.sync_shared_product_images(v_product_id, v_branch_id);
  end if;

  if tg_op = 'UPDATE'
     and (
       old.product_id is distinct from new.product_id
       or old.branch_id is distinct from new.branch_id
     ) then
    select p.is_shared
      into v_is_shared
      from public.products p
     where p.branch_id = old.branch_id
       and p.id = old.product_id;

    if coalesce(v_is_shared, false) then
      perform public.sync_shared_product_images(old.product_id, old.branch_id);
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.sync_shared_product_images_trigger()
  from public, anon, authenticated;

drop trigger if exists product_images_sync_shared on public.product_images;
create trigger product_images_sync_shared
after insert or update or delete on public.product_images
for each row execute function public.sync_shared_product_images_trigger();

-- ── 5. Permisos y recarga de esquema ────────────────────────────────────────
grant select on public.products to anon, authenticated;
notify pgrst, 'reload schema';
