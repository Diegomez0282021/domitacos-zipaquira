begin;

select plan(26);

insert into auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
values
  ('00000000-0000-0000-0000-000000000000', '79000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'gallery-admin@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '79000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'gallery-superadmin@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '79000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'gallery-mesero@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

alter table public.profiles disable trigger profiles_prevent_role_escalation;
insert into public.profiles (id, full_name, role)
values
  ('79000000-0000-0000-0000-000000000001', 'Gallery Admin', 'admin'),
  ('79000000-0000-0000-0000-000000000002', 'Gallery Superadmin', 'superadmin'),
  ('79000000-0000-0000-0000-000000000003', 'Gallery Mesero', 'mesero')
on conflict (id) do update
  set full_name = excluded.full_name,
      role = excluded.role;
alter table public.profiles enable trigger profiles_prevent_role_escalation;

insert into public.products
  (branch_id, id, name, description, price, category, image, available, popular)
values
  ('zipaquira-centro', 'gallery-taco', 'Taco Galería', 'Producto de prueba', 10000, 'Tacos', 'images/original.jpg', true, false),
  ('zipaquira-centro', 'gallery-hidden', 'Taco Oculto', 'Producto de prueba', 10000, 'Tacos', 'images/original.jpg', false, false)
on conflict (branch_id, id) do nothing;

select ok(
  (select relrowsecurity from pg_class where oid = 'public.product_images'::regclass),
  'product_images has row level security enabled'
);
select ok(
  exists(
    select 1 from pg_policies
     where schemaname = 'public'
       and tablename = 'product_images'
       and policyname = 'product_images_select'
  ),
  'product_images select policy exists'
);
select ok(
  exists(
    select 1 from pg_policies
     where schemaname = 'public'
       and tablename = 'product_images'
       and policyname = 'product_images_write'
  ),
  'product_images write policy exists'
);
select ok(
  exists(
    select 1 from pg_trigger
     where tgname = 'product_images_sync_cover'
       and tgrelid = 'public.product_images'::regclass
  ),
  'cover sync trigger exists'
);
select ok(
  has_function_privilege('authenticated', 'public.replace_product_images(text,jsonb,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.replace_product_images(text,jsonb,text)', 'EXECUTE'),
  'replace_product_images is executable only by authenticated users'
);
select ok(
  not has_function_privilege('anon', 'public.sync_product_cover_image()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.sync_product_cover_image()', 'EXECUTE'),
  'cover sync trigger function cannot be called directly'
);
select ok(
  not has_table_privilege('anon', 'public.product_images', 'INSERT'),
  'anonymous users cannot insert product images'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '79000000-0000-0000-0000-000000000001', true);

select lives_ok(
  $$ insert into public.product_images (product_id, image_url, storage_path, sort_order)
     values (
       'gallery-hidden',
       'https://proyecto.supabase.co/storage/v1/object/public/product-images/products/gallery-hidden/hidden.jpg',
       'products/gallery-hidden/hidden.jpg',
       0
     ) $$,
  'admin can insert a gallery row directly'
);
select is(
  (select image from public.products where id = 'gallery-hidden'),
  'https://proyecto.supabase.co/storage/v1/object/public/product-images/products/gallery-hidden/hidden.jpg',
  'inserting a gallery row copies its cover to products.image'
);

select lives_ok(
  $$ select public.replace_product_images(
       'gallery-taco',
       '[
         {"image_url":"https://proyecto.supabase.co/storage/v1/object/public/product-images/products/gallery-taco/a.jpg","storage_path":"products/gallery-taco/a.jpg"},
         {"image_url":"https://proyecto.supabase.co/storage/v1/object/public/product-images/products/gallery-taco/b.jpg","storage_path":"products/gallery-taco/b.jpg"}
       ]'::jsonb
     ) $$,
  'admin can replace a product gallery atomically'
);
select is(
  (select image from public.products where id = 'gallery-taco'),
  'https://proyecto.supabase.co/storage/v1/object/public/product-images/products/gallery-taco/a.jpg',
  'the first gallery photo becomes products.image'
);
select is(
  (select count(*)::integer from public.product_images where product_id = 'gallery-taco'),
  2,
  'the gallery stores every uploaded photo'
);
select is(
  (
    select image_url
      from public.product_images
     where product_id = 'gallery-taco'
       and sort_order = 1
  ),
  'https://proyecto.supabase.co/storage/v1/object/public/product-images/products/gallery-taco/b.jpg',
  'the gallery preserves the requested order'
);

select lives_ok(
  $$ select public.replace_product_images(
       'gallery-taco',
       '[
         {"image_url":"https://proyecto.supabase.co/storage/v1/object/public/product-images/products/gallery-taco/b.jpg","storage_path":"products/gallery-taco/b.jpg"},
         {"image_url":"https://proyecto.supabase.co/storage/v1/object/public/product-images/products/gallery-taco/a.jpg","storage_path":"products/gallery-taco/a.jpg"}
       ]'::jsonb
     ) $$,
  'admin can reorder the gallery'
);
select is(
  (select image from public.products where id = 'gallery-taco'),
  'https://proyecto.supabase.co/storage/v1/object/public/product-images/products/gallery-taco/b.jpg',
  'reordering updates the cover in products.image'
);

select lives_ok(
  $$ delete from public.product_images
      where product_id = 'gallery-taco'
        and image_url = 'https://proyecto.supabase.co/storage/v1/object/public/product-images/products/gallery-taco/b.jpg' $$,
  'admin can delete an individual gallery photo'
);
select is(
  (select count(*)::integer from public.product_images where product_id = 'gallery-taco'),
  1,
  'only the remaining gallery photo stays after deletion'
);
select is(
  (select image from public.products where id = 'gallery-taco'),
  'https://proyecto.supabase.co/storage/v1/object/public/product-images/products/gallery-taco/a.jpg',
  'deleting the cover promotes the next gallery photo'
);

select throws_ok(
  $$ select public.replace_product_images('gallery-taco', '[]'::jsonb) $$,
  '23514',
  'El producto necesita al menos una fotografía',
  'a product gallery cannot be saved empty'
);

select set_config('request.jwt.claim.sub', '79000000-0000-0000-0000-000000000002', true);
select lives_ok(
  $$ select public.replace_product_images(
       'gallery-taco',
       '[
         {"image_url":"https://proyecto.supabase.co/storage/v1/object/public/product-images/products/gallery-taco/c.jpg","storage_path":"products/gallery-taco/c.jpg"}
       ]'::jsonb
     ) $$,
  'superadmin can replace a product gallery'
);
select is(
  (select image from public.products where id = 'gallery-taco'),
  'https://proyecto.supabase.co/storage/v1/object/public/product-images/products/gallery-taco/c.jpg',
  'superadmin cover update persists'
);

select set_config('request.jwt.claim.sub', '79000000-0000-0000-0000-000000000003', true);
select throws_ok(
  $$ select public.replace_product_images(
       'gallery-taco',
       '[{"image_url":"https://proyecto.supabase.co/storage/v1/object/public/product-images/products/gallery-taco/x.jpg"}]'::jsonb
     ) $$,
  '42501',
  'Solo un administrador puede administrar las fotos del producto',
  'non-admin staff cannot call the gallery RPC'
);
select throws_ok(
  $$ insert into public.product_images (product_id, image_url)
     values (
       'gallery-taco',
       'https://proyecto.supabase.co/storage/v1/object/public/product-images/products/gallery-taco/x.jpg'
     ) $$,
  '42501',
  'new row violates row-level security policy for table "product_images"',
  'non-admin staff cannot insert gallery rows directly'
);
select is(
  (select count(*)::integer from public.product_images),
  2,
  'staff can read galleries for available and unavailable products'
);

select set_config('request.jwt.claim.sub', '', true);
set local role anon;
select is(
  (select count(*)::integer from public.product_images),
  1,
  'anonymous visitors only see galleries for available products'
);
select is(
  (select count(*)::integer from public.product_images where product_id = 'gallery-hidden'),
  0,
  'anonymous visitors cannot see hidden product galleries'
);

select * from finish();
rollback;
