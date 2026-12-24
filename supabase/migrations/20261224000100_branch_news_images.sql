-- Imagen opcional para las novedades de cada sucursal.
-- Se sube al bucket público product-images (carpeta news/<sucursal>/).
alter table public.branch_news
  add column if not exists image_url text;

comment on column public.branch_news.image_url is
  'URL pública de la imagen opcional de la novedad (Supabase Storage, carpeta news).';
