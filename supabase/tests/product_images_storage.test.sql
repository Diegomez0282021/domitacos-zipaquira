begin;

select plan(16);

select is(
  (select count(*)::integer from storage.buckets where id = 'product-images'),
  1,
  'product-images bucket exists'
);
select is(
  (select public from storage.buckets where id = 'product-images'),
  true,
  'product-images bucket is public for menu reads'
);
select is(
  (select file_size_limit from storage.buckets where id = 'product-images'),
  5242880::bigint,
  'product-images bucket enforces the 5 MB upload limit'
);
select ok(
  (
    select allowed_mime_types @> array['image/jpeg', 'image/png', 'image/webp']
      from storage.buckets
     where id = 'product-images'
  ),
  'product-images bucket only accepts JPG, PNG and WebP'
);

select ok(
  exists(
    select 1 from pg_policies
     where schemaname = 'storage'
       and tablename = 'objects'
       and policyname = 'product_images_public_read'
  ),
  'public read policy exists for product images'
);
select ok(
  exists(
    select 1 from pg_policies
     where schemaname = 'storage'
       and tablename = 'objects'
       and policyname = 'product_images_admin_insert'
  ),
  'admin insert policy exists for product images'
);
select ok(
  exists(
    select 1 from pg_policies
     where schemaname = 'storage'
       and tablename = 'objects'
       and policyname = 'product_images_admin_update'
  ),
  'admin update policy exists for product images'
);
select ok(
  exists(
    select 1 from pg_policies
     where schemaname = 'storage'
       and tablename = 'objects'
       and policyname = 'product_images_admin_delete'
  ),
  'admin delete policy exists for product images'
);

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
  ('00000000-0000-0000-0000-000000000000', '78000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'images-admin@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '78000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'images-superadmin@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '78000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'images-mesero@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

alter table public.profiles disable trigger profiles_prevent_role_escalation;
insert into public.profiles (id, full_name, role)
values
  ('78000000-0000-0000-0000-000000000001', 'Images Admin', 'admin'),
  ('78000000-0000-0000-0000-000000000002', 'Images Superadmin', 'superadmin'),
  ('78000000-0000-0000-0000-000000000003', 'Images Mesero', 'mesero')
on conflict (id) do update
  set full_name = excluded.full_name,
      role = excluded.role;
alter table public.profiles enable trigger profiles_prevent_role_escalation;

set local role authenticated;
select set_config('request.jwt.claim.sub', '78000000-0000-0000-0000-000000000001', true);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('product-images', 'products/test/admin.jpg') $$,
  'admin can upload a product image'
);

select set_config('request.jwt.claim.sub', '78000000-0000-0000-0000-000000000002', true);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('product-images', 'products/test/superadmin.jpg') $$,
  'superadmin can upload a product image'
);

select set_config('request.jwt.claim.sub', '78000000-0000-0000-0000-000000000003', true);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('product-images', 'products/test/mesero.jpg') $$,
  '42501',
  'new row violates row-level security policy for table "objects"',
  'non-admin staff cannot upload product images'
);
select lives_ok(
  $$ delete from storage.objects
      where bucket_id = 'product-images'
        and name = 'products/test/admin.jpg' $$,
  'non-admin delete is filtered by RLS without error'
);
select is(
  (
    select count(*)::integer
      from storage.objects
     where bucket_id = 'product-images'
       and name = 'products/test/admin.jpg'
  ),
  1,
  'product image remains after rejected delete'
);

set local role anon;
select is(
  (
    select count(*)::integer
      from storage.objects
     where bucket_id = 'product-images'
       and name = 'products/test/admin.jpg'
  ),
  1,
  'public can read product images'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '78000000-0000-0000-0000-000000000001', true);
select lives_ok(
  $$ delete from storage.objects
      where bucket_id = 'product-images'
        and name = 'products/test/admin.jpg' $$,
  'admin can delete a product image'
);
select is(
  (
    select count(*)::integer
      from storage.objects
     where bucket_id = 'product-images'
       and name = 'products/test/admin.jpg'
  ),
  0,
  'product image is removed after admin delete'
);

select * from finish();
rollback;
