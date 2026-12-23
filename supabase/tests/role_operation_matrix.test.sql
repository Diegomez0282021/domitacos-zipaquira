begin;

select plan(9);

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
  ('00000000-0000-0000-0000-000000000000', '75000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'matrix-kitchen@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '75000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'matrix-mesero@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '75000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'matrix-delivery@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '75000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', 'matrix-admin@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

alter table public.profiles disable trigger profiles_prevent_role_escalation;
insert into public.profiles (id, full_name, role)
values
  ('75000000-0000-0000-0000-000000000001', 'Cocina Matriz', 'kitchen'),
  ('75000000-0000-0000-0000-000000000002', 'Mesero Matriz', 'mesero'),
  ('75000000-0000-0000-0000-000000000003', 'Domiciliario Matriz', 'delivery'),
  ('75000000-0000-0000-0000-000000000004', 'Admin Matriz', 'admin')
on conflict (id) do update
  set full_name = excluded.full_name,
      role = excluded.role;
alter table public.profiles enable trigger profiles_prevent_role_escalation;

insert into public.restaurant_tables (branch_id, number, zone, seats)
values ('zipaquira-centro', 91, 'Salón', 4)
on conflict (branch_id, number) do nothing;

insert into public.orders (
  id, service_type, table_number, customer_name, payment_method,
  subtotal, delivery_fee, total, status
)
values (
  '85000000-0000-0000-0000-000000000001', 'dine_in', 91, 'Mesa Matriz',
  'cash', 10000, 0, 10000, 'ready'
)
on conflict (id) do nothing;

set local role authenticated;

-- ── Cocina: solo preparar pedidos ───────────────────────────────────────────
select set_config('request.jwt.claim.sub', '75000000-0000-0000-0000-000000000001', true);

select throws_ok(
  $$ select public.pay_table(91, 'cash') $$,
  '42501',
  'Solo un mesero o administrador puede cobrar',
  'kitchen cannot charge a table'
);
select throws_ok(
  $$ select public.pay_order('85000000-0000-0000-0000-000000000001', 'cash') $$,
  '42501',
  'Solo un mesero o administrador puede cobrar',
  'kitchen cannot charge an order'
);
select throws_ok(
  $$ select public.release_table(91) $$,
  '42501',
  'Solo un mesero o administrador puede liberar mesas',
  'kitchen cannot release a table'
);
select throws_ok(
  $$ select public.place_order(
       p_service_type => 'dine_in',
       p_table_number => 91,
       p_customer_name => 'Cocina',
       p_phone => '3000000000',
       p_address => '',
       p_address_notes => '',
       p_payment_method => 'cash',
       p_tip => 0,
       p_eta_minutes => 22,
       p_items => '[{"product_id":"x","quantity":1}]'::jsonb,
       p_waiter => 'Cocina',
       p_idempotency_key => 'matrix-kitchen-key-0001'
     ) $$,
  '42501',
  'Solo un mesero o administrador puede crear pedidos del personal',
  'kitchen cannot create staff orders'
);

-- ── Domiciliario: solo su ruta ──────────────────────────────────────────────
select set_config('request.jwt.claim.sub', '75000000-0000-0000-0000-000000000003', true);

select throws_ok(
  $$ select public.pay_table(91, 'cash') $$,
  '42501',
  'Solo un mesero o administrador puede cobrar',
  'delivery cannot charge a table'
);
select throws_ok(
  $$ select public.reopen_table(91) $$,
  '42501',
  'Solo un mesero o administrador puede reabrir mesas',
  'delivery cannot reopen a table'
);
select throws_ok(
  $$ select public.place_order(
       p_service_type => 'delivery',
       p_table_number => null,
       p_customer_name => 'Domiciliario',
       p_phone => '3000000000',
       p_address => 'Calle 1',
       p_address_notes => '',
       p_address_latitude => 5.0,
       p_address_longitude => -74.0,
       p_payment_method => 'cash',
       p_tip => 0,
       p_eta_minutes => 38,
       p_items => '[{"product_id":"x","quantity":1}]'::jsonb,
       p_waiter => null,
       p_idempotency_key => 'matrix-delivery-key-0001'
     ) $$,
  '42501',
  'Solo un mesero o administrador puede crear pedidos del personal',
  'delivery cannot create staff orders'
);

-- ── Mesero y admin: sí pueden operar mesas ─────────────────────────────────
select set_config('request.jwt.claim.sub', '75000000-0000-0000-0000-000000000002', true);
select lives_ok(
  $$ select public.pay_table(91, 'cash') $$,
  'mesero can charge a table'
);

select set_config('request.jwt.claim.sub', '75000000-0000-0000-0000-000000000004', true);
select lives_ok(
  $$ select public.reopen_table(91) $$,
  'admin can reopen a table'
);

select * from finish();
rollback;
