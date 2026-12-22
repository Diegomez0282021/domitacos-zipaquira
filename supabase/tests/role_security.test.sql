begin;

select plan(18);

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
  ('00000000-0000-0000-0000-000000000000', '73000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'role-superadmin@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '73000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'role-admin@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '73000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'role-admin-other@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '73000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', 'role-client@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '73000000-0000-0000-0000-000000000005', 'authenticated', 'authenticated', 'role-bootstrap@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

alter table public.profiles disable trigger profiles_prevent_role_escalation;
insert into public.profiles (id, full_name, role)
values
  ('73000000-0000-0000-0000-000000000001', 'Super Admin', 'superadmin'),
  ('73000000-0000-0000-0000-000000000002', 'Admin Actor', 'admin'),
  ('73000000-0000-0000-0000-000000000003', 'Other Admin', 'admin'),
  ('73000000-0000-0000-0000-000000000004', 'Target Client', 'client'),
  ('73000000-0000-0000-0000-000000000005', 'Bootstrap User', 'client')
on conflict (id) do update
  set full_name = excluded.full_name,
      role = excluded.role;
alter table public.profiles enable trigger profiles_prevent_role_escalation;

select lives_ok(
  $$ update public.profiles
        set role = 'superadmin'
      where id = '73000000-0000-0000-0000-000000000005' $$,
  'SQL Editor can bootstrap a superadmin without a JWT'
);
select is(
  (select role::text from public.profiles where id = '73000000-0000-0000-0000-000000000005'),
  'superadmin',
  'SQL Editor superadmin bootstrap persists'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '73000000-0000-0000-0000-000000000002', true);

select throws_ok(
  $$ update public.profiles
        set role = 'superadmin'
      where id = '73000000-0000-0000-0000-000000000002' $$,
  '42501',
  'Solo un superadministrador puede asignar el rol superadministrador',
  'admin cannot promote themselves to superadmin'
);
select is(
  (select role::text from public.profiles where id = '73000000-0000-0000-0000-000000000002'),
  'admin',
  'admin role remains intact after self-promotion attempt'
);

select throws_ok(
  $$ update public.profiles
        set role = 'mesero'
      where id = '73000000-0000-0000-0000-000000000002' $$,
  '42501',
  'Un administrador no puede modificar sus propios permisos',
  'admin cannot change their own role'
);
select is(
  (select role::text from public.profiles where id = '73000000-0000-0000-0000-000000000002'),
  'admin',
  'admin role remains intact after self-demotion attempt'
);

select throws_ok(
  $$ update public.profiles
        set role = 'superadmin'
      where id = '73000000-0000-0000-0000-000000000004' $$,
  '42501',
  'Solo un superadministrador puede asignar el rol superadministrador',
  'admin cannot promote another account to superadmin'
);
select is(
  (select role::text from public.profiles where id = '73000000-0000-0000-0000-000000000004'),
  'client',
  'other account role remains unchanged after rejected promotion'
);

select throws_ok(
  $$ update public.profiles
        set role = 'client'
      where id = '73000000-0000-0000-0000-000000000001' $$,
  '42501',
  'Solo un superadministrador puede modificar una cuenta superadministradora',
  'admin cannot demote a superadmin'
);
select is(
  (select role::text from public.profiles where id = '73000000-0000-0000-0000-000000000001'),
  'superadmin',
  'superadmin role remains intact after rejected demotion'
);

select throws_ok(
  $$ update public.profiles
        set full_name = 'Hacked Super Admin'
      where id = '73000000-0000-0000-0000-000000000001' $$,
  '42501',
  'Solo un superadministrador puede modificar una cuenta superadministradora',
  'admin cannot modify a superadmin profile'
);
select is(
  (select full_name from public.profiles where id = '73000000-0000-0000-0000-000000000001'),
  'Super Admin',
  'superadmin profile remains intact after rejected update'
);

select lives_ok(
  $$ update public.profiles
        set role = 'mesero'
      where id = '73000000-0000-0000-0000-000000000004' $$,
  'admin can still assign operational staff roles'
);
select is(
  (select role::text from public.profiles where id = '73000000-0000-0000-0000-000000000004'),
  'mesero',
  'operational role update persists'
);

select set_config('request.jwt.claim.sub', '73000000-0000-0000-0000-000000000001', true);

select lives_ok(
  $$ update public.profiles
        set role = 'superadmin'
      where id = '73000000-0000-0000-0000-000000000004' $$,
  'superadmin can assign the superadmin role'
);
select is(
  (select role::text from public.profiles where id = '73000000-0000-0000-0000-000000000004'),
  'superadmin',
  'superadmin assignment persists'
);

select lives_ok(
  $$ update public.profiles
        set role = 'client'
      where id = '73000000-0000-0000-0000-000000000004' $$,
  'superadmin can modify another superadmin role'
);
select is(
  (select role::text from public.profiles where id = '73000000-0000-0000-0000-000000000004'),
  'client',
  'superadmin modification persists'
);

select * from finish();
rollback;
