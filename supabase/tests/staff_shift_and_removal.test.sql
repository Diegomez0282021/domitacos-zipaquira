begin;

select plan(16);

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
  ('00000000-0000-0000-0000-000000000000', '74000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'staff-admin@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '74000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'staff-mesero@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '74000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'staff-mesero-unlinked@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '74000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', 'staff-sql-editor@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

alter table public.profiles disable trigger profiles_prevent_role_escalation;
insert into public.profiles (id, full_name, role)
values
  ('74000000-0000-0000-0000-000000000001', 'Staff Admin', 'admin'),
  ('74000000-0000-0000-0000-000000000002', 'Ana Mesera', 'mesero'),
  ('74000000-0000-0000-0000-000000000003', 'Ana Mesera', 'mesero'),
  ('74000000-0000-0000-0000-000000000004', 'SQL Editor Bootstrap', 'client')
on conflict (id) do update
  set full_name = excluded.full_name,
      role = excluded.role;
alter table public.profiles enable trigger profiles_prevent_role_escalation;

insert into public.staff (
  id, profile_id, name, role, phone, shift, status, deliveries, rating
)
values
  ('75000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000002', 'Ana Mesera', 'Mesero', '3000000000', '12:00 p.m. – 8:00 p.m.', 'off', 0, 5),
  ('75000000-0000-0000-0000-000000000003', null, 'Ana Mesera', 'Mesero', '3000000002', '12:00 p.m. – 8:00 p.m.', 'off', 0, 5),
  ('75000000-0000-0000-0000-000000000002', '74000000-0000-0000-0000-000000000001', 'Staff Admin', 'Administradora', '3000000001', '8:00 a.m. – 5:00 p.m.', 'active', 0, 5);

insert into public.orders (
  id, service_type, customer_name, payment_method, subtotal, delivery_fee,
  total, waiter
)
values (
  '76000000-0000-0000-0000-000000000001',
  'delivery',
  'Cliente histórico',
  'cash',
  10000,
  0,
  10000,
  'Ana Mesera'
);

select lives_ok(
  $$ update public.profiles
       set role = 'mesero'
     where id = '74000000-0000-0000-0000-000000000004' $$,
  'privileged SQL Editor can still assign initial app roles without a JWT'
);
select is(
  (select role::text from public.profiles where id = '74000000-0000-0000-0000-000000000004'),
  'mesero',
  'SQL Editor role bootstrap is persisted'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '74000000-0000-0000-0000-000000000002', true);

select is(
  public.start_mesero_shift(),
  true,
  'linked mesero login check-in activates the roster entry'
);
select is(
  (select status::text from public.staff where id = '75000000-0000-0000-0000-000000000001'),
  'active',
  'automatic check-in sets status active'
);
select is(
  (select profile_id from public.staff where id = '75000000-0000-0000-0000-000000000001'),
  '74000000-0000-0000-0000-000000000002'::uuid,
  'the linked roster entry keeps its authenticated profile'
);

select set_config('request.jwt.claim.sub', '74000000-0000-0000-0000-000000000003', true);
select is(
  public.start_mesero_shift(),
  false,
  'mesero cannot claim an unlinked roster entry based on an editable name'
);
select is(
  (select profile_id from public.staff where id = '75000000-0000-0000-0000-000000000003'),
  null::uuid,
  'unlinked roster entry remains unclaimed'
);

select set_config('request.jwt.claim.sub', '74000000-0000-0000-0000-000000000001', true);
select is(
  public.remove_staff_member('75000000-0000-0000-0000-000000000001'),
  true,
  'admin can remove a team member'
);
select is(
  (select count(*)::integer from public.staff where id = '75000000-0000-0000-0000-000000000001'),
  0,
  'removed member is deleted from the roster'
);
select is(
  (select role::text from public.profiles where id = '74000000-0000-0000-0000-000000000002'),
  'client',
  'linked account loses staff permissions but remains an account'
);
select is(
  (select count(*)::integer from public.orders where id = '76000000-0000-0000-0000-000000000001'),
  1,
  'historical orders remain after roster removal'
);

select set_config('request.jwt.claim.sub', '74000000-0000-0000-0000-000000000002', true);
select throws_ok(
  $$ select public.start_mesero_shift() $$,
  '42501',
  'Solo un mesero autenticado puede iniciar su turno',
  'removed member can no longer start a staff shift'
);
select throws_ok(
  $$ select public.remove_staff_member('75000000-0000-0000-0000-000000000002') $$,
  '42501',
  'Solo un administrador puede retirar integrantes del equipo',
  'removed member cannot remove other staff'
);

select set_config('request.jwt.claim.sub', '74000000-0000-0000-0000-000000000001', true);
select throws_ok(
  $$ select public.remove_staff_member('75000000-0000-0000-0000-000000000002') $$,
  '23514',
  'No se puede retirar al último administrador',
  'the last admin cannot remove their own access'
);
select throws_ok(
  $$ update public.profiles
       set role = 'client'
     where id = '74000000-0000-0000-0000-000000000001' $$,
  '23514',
  'No se puede retirar al último administrador',
  'direct profile update also cannot demote the last admin'
);
select is(
  (select role::text from public.profiles where id = '74000000-0000-0000-0000-000000000001'),
  'admin',
  'last admin access remains intact after rejected removal'
);

select * from finish();
rollback;
