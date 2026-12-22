-- DomiTacos · Galería de imágenes por producto
--
-- Cada producto puede tener varias fotos ordenadas. La primera (menor
-- sort_order) es la portada y se copia en public.products.image para mantener
-- compatibilidad con el menú, los pedidos y las integraciones existentes.
--
-- RLS:
--   · Lectura pública solo para fotos de productos disponibles (o staff).
--   · Escritura (insert/update/delete) solo para admin/superadmin.
--   · El RPC replace_product_images reemplaza la galería de forma atómica.

create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products (id) on delete cascade,
  image_url text not null check (char_length(btrim(image_url)) > 0),
  -- Ruta dentro del bucket product-images (null para imágenes de ejemplo).
  storage_path text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists product_images_product_sort_idx
  on public.product_images (product_id, sort_order, created_at, id);

alter table public.product_images enable row level security;

drop policy if exists product_images_select on public.product_images;
create policy product_images_select on public.product_images
  for select to anon, authenticated
  using (
    exists (
      select 1
        from public.products p
       where p.id = product_images.product_id
         and (p.available or public.is_staff())
    )
  );

drop policy if exists product_images_write on public.product_images;
create policy product_images_write on public.product_images
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select on public.product_images to anon, authenticated;
grant insert, update, delete on public.product_images to authenticated;

-- Mantiene products.image sincronizado con la primera foto de la galería.
create or replace function public.sync_product_cover_image()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_product_id text;
  cover_url text;
begin
  if tg_op = 'DELETE' then
    target_product_id := old.product_id;
  else
    target_product_id := new.product_id;
  end if;

  select pi.image_url
    into cover_url
    from public.product_images pi
   where pi.product_id = target_product_id
   order by pi.sort_order asc, pi.created_at asc, pi.id asc
   limit 1;

  if cover_url is not null then
    update public.products
       set image = cover_url,
           updated_at = now()
     where id = target_product_id
       and image is distinct from cover_url;
  end if;

  if tg_op = 'UPDATE' and old.product_id is distinct from new.product_id then
    select pi.image_url
      into cover_url
      from public.product_images pi
     where pi.product_id = old.product_id
     order by pi.sort_order asc, pi.created_at asc, pi.id asc
     limit 1;

    if cover_url is not null then
      update public.products
         set image = cover_url,
             updated_at = now()
       where id = old.product_id
         and image is distinct from cover_url;
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists product_images_sync_cover on public.product_images;
create trigger product_images_sync_cover
after insert or update or delete on public.product_images
for each row execute function public.sync_product_cover_image();

-- Reemplaza la galería completa de un producto en una sola transacción.
-- El frontend envía las fotos en el orden final; la primera queda como portada.
create or replace function public.replace_product_images(
  p_product_id text,
  p_images jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cover_url text;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede administrar las fotos del producto'
      using errcode = '42501';
  end if;

  if not exists (select 1 from public.products where id = p_product_id) then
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

  delete from public.product_images where product_id = p_product_id;

  insert into public.product_images (product_id, image_url, storage_path, sort_order)
  select p_product_id,
         btrim(item->>'image_url'),
         nullif(btrim(coalesce(item->>'storage_path', '')), ''),
         (ord - 1)::integer
    from jsonb_array_elements(p_images) with ordinality as t(item, ord)
   order by ord;

  select pi.image_url
    into cover_url
    from public.product_images pi
   where pi.product_id = p_product_id
   order by pi.sort_order asc, pi.created_at asc, pi.id asc
   limit 1;

  update public.products
     set image = cover_url,
         updated_at = now()
   where id = p_product_id;
end;
$$;

revoke all on function public.sync_product_cover_image() from public, anon, authenticated;
revoke all on function public.replace_product_images(text, jsonb)
  from public, anon, authenticated;
grant execute on function public.replace_product_images(text, jsonb)
  to authenticated;
