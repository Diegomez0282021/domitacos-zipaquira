begin;

select plan(25);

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
  ('00000000-0000-0000-0000-000000000000', '71000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'wa-client@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '71000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'wa-admin@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '71000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'wa-mesero@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '71000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', 'wa-delivery@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '71000000-0000-0000-0000-000000000005', 'authenticated', 'authenticated', 'wa-kitchen@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '71000000-0000-0000-0000-000000000006', 'authenticated', 'authenticated', 'wa-superadmin@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

alter table public.profiles disable trigger profiles_prevent_role_escalation;
insert into public.profiles (id, full_name, role)
values
  ('71000000-0000-0000-0000-000000000001', 'WhatsApp Client', 'client'),
  ('71000000-0000-0000-0000-000000000002', 'WhatsApp Admin', 'admin'),
  ('71000000-0000-0000-0000-000000000003', 'WhatsApp Mesero', 'mesero'),
  ('71000000-0000-0000-0000-000000000004', 'WhatsApp Delivery', 'delivery'),
  ('71000000-0000-0000-0000-000000000005', 'WhatsApp Kitchen', 'kitchen'),
  ('71000000-0000-0000-0000-000000000006', 'WhatsApp Superadmin', 'superadmin')
on conflict (id) do update set role = excluded.role;
alter table public.profiles enable trigger profiles_prevent_role_escalation;

insert into public.orders (
  id, customer_id, service_type, customer_name, phone, address,
  payment_method, subtotal, delivery_fee, total
)
values
  ('72000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', 'delivery', 'WhatsApp Client', '3000000000', 'Calle 1', 'cash', 10000, 0, 10000),
  ('72000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001', 'delivery', 'WhatsApp Client', '3000000000', 'Calle 1', 'cash', 10000, 0, 10000),
  ('72000000-0000-0000-0000-000000000003', '71000000-0000-0000-0000-000000000001', 'delivery', 'WhatsApp Client', '3000000000', 'Calle 1', 'cash', 10000, 0, 10000),
  ('72000000-0000-0000-0000-000000000004', '71000000-0000-0000-0000-000000000001', 'delivery', 'WhatsApp Client', '3000000000', 'Calle 1', 'cash', 10000, 0, 10000)
on conflict (id) do nothing;

insert into public.order_items (order_id, name, price, quantity)
values
  ('72000000-0000-0000-0000-000000000001', 'Taco de prueba', 10000, 1),
  ('72000000-0000-0000-0000-000000000002', 'Taco de prueba', 10000, 1),
  ('72000000-0000-0000-0000-000000000003', 'Taco de prueba', 10000, 1);

insert into public.order_status_history (order_id, status)
values ('72000000-0000-0000-0000-000000000001', 'pending');

create temporary table whatsapp_confirmation_test_snapshot (
  confirmed_at timestamptz not null
);
grant select, insert on whatsapp_confirmation_test_snapshot to authenticated;

select ok(
  not has_function_privilege(
    'anon',
    'public.confirm_order_whatsapp(uuid)',
    'EXECUTE'
  ),
  'anonymous role cannot execute the confirmation RPC'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.confirm_order_whatsapp(uuid)',
    'EXECUTE'
  ),
  'authenticated role can invoke the RPC and is checked inside it'
);
select ok(
  not has_column_privilege(
    'authenticated',
    'public.orders',
    'whatsapp_confirmed_at',
    'UPDATE'
  )
  and not has_column_privilege(
    'authenticated',
    'public.orders',
    'whatsapp_confirmed_by',
    'UPDATE'
  ),
  'authenticated role cannot update confirmation columns directly'
);
select ok(
  not has_column_privilege(
    'authenticated',
    'public.orders',
    'status',
    'UPDATE'
  )
  and not has_column_privilege(
    'authenticated',
    'public.orders',
    'courier',
    'UPDATE'
  )
  and not has_column_privilege(
    'authenticated',
    'public.orders',
    'paid_at',
    'UPDATE'
  ),
  'authenticated role cannot update status, courier or paid_at columns directly'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '71000000-0000-0000-0000-000000000001', true);

select is(
  (select count(*)::integer from public.orders where id = '72000000-0000-0000-0000-000000000001'),
  0,
  'customer cannot read an unverified order'
);
select is(
  (select count(*)::integer from public.order_items where order_id = '72000000-0000-0000-0000-000000000001'),
  0,
  'customer cannot read items before verification'
);
select is(
  (select count(*)::integer from public.order_status_history where order_id = '72000000-0000-0000-0000-000000000001'),
  0,
  'customer cannot read status history before verification'
);
select throws_ok(
  $$ select * from public.confirm_order_whatsapp('72000000-0000-0000-0000-000000000001') $$,
  '42501',
  'No tienes permiso para validar pedidos por WhatsApp',
  'customer cannot confirm an order'
);

select set_config('request.jwt.claim.sub', '71000000-0000-0000-0000-000000000005', true);
select throws_ok(
  $$ select * from public.confirm_order_whatsapp('72000000-0000-0000-0000-000000000001') $$,
  '42501',
  'No tienes permiso para validar pedidos por WhatsApp',
  'kitchen cannot confirm an order'
);
select set_config('request.jwt.claim.sub', '71000000-0000-0000-0000-000000000006', true);
select lives_ok(
  $$ select * from public.confirm_order_whatsapp('72000000-0000-0000-0000-000000000004') $$,
  'superadmin can confirm an order'
);
select is(
  (select whatsapp_confirmed_by from public.orders where id = '72000000-0000-0000-0000-000000000004'),
  '71000000-0000-0000-0000-000000000006'::uuid,
  'superadmin is recorded as the confirmer'
);

select set_config('request.jwt.claim.sub', '71000000-0000-0000-0000-000000000002', true);
select lives_ok(
  $$ select * from public.confirm_order_whatsapp('72000000-0000-0000-0000-000000000001') $$,
  'admin can confirm after checking the received message'
);
insert into whatsapp_confirmation_test_snapshot
select whatsapp_confirmed_at
  from public.orders
 where id = '72000000-0000-0000-0000-000000000001';
select is(
  (select whatsapp_confirmed_by from public.orders where id = '72000000-0000-0000-0000-000000000001'),
  '71000000-0000-0000-0000-000000000002'::uuid,
  'confirmation actor comes from the authenticated admin'
);

select set_config('request.jwt.claim.sub', '71000000-0000-0000-0000-000000000004', true);
select lives_ok(
  $$ select * from public.confirm_order_whatsapp('72000000-0000-0000-0000-000000000001') $$,
  'repeated confirmation is idempotent'
);
select is(
  (select whatsapp_confirmed_by from public.orders where id = '72000000-0000-0000-0000-000000000001'),
  '71000000-0000-0000-0000-000000000002'::uuid,
  'repeated confirmation preserves the first actor'
);
select is(
  (select whatsapp_confirmed_at from public.orders where id = '72000000-0000-0000-0000-000000000001'),
  (select confirmed_at from whatsapp_confirmation_test_snapshot),
  'repeated confirmation preserves the first timestamp'
);

select set_config('request.jwt.claim.sub', '71000000-0000-0000-0000-000000000003', true);
select lives_ok(
  $$ select * from public.confirm_order_whatsapp('72000000-0000-0000-0000-000000000002') $$,
  'mesero can confirm an order'
);
select is(
  (select whatsapp_confirmed_by from public.orders where id = '72000000-0000-0000-0000-000000000002'),
  '71000000-0000-0000-0000-000000000003'::uuid,
  'mesero is recorded as the confirmer'
);

select set_config('request.jwt.claim.sub', '71000000-0000-0000-0000-000000000004', true);
select lives_ok(
  $$ select * from public.confirm_order_whatsapp('72000000-0000-0000-0000-000000000003') $$,
  'delivery can confirm an order'
);
select is(
  (select whatsapp_confirmed_by from public.orders where id = '72000000-0000-0000-0000-000000000003'),
  '71000000-0000-0000-0000-000000000004'::uuid,
  'delivery is recorded as the confirmer'
);

select set_config('request.jwt.claim.sub', '71000000-0000-0000-0000-000000000002', true);
select throws_ok(
  $$ update public.orders
       set whatsapp_confirmed_at = now(),
           whatsapp_confirmed_by = '71000000-0000-0000-0000-000000000002'
     where id = '72000000-0000-0000-0000-000000000003' $$,
  '42501',
  null,
  'confirmation columns cannot be changed through direct REST updates'
);
select lives_ok(
  $$ select public.update_order_status(
       '72000000-0000-0000-0000-000000000003',
       'ready',
       'Domiciliario de prueba'
     ) $$,
  'staff can still update operational order fields through the status RPC'
);

select set_config('request.jwt.claim.sub', '71000000-0000-0000-0000-000000000001', true);
select is(
  (select count(*)::integer from public.orders where id = '72000000-0000-0000-0000-000000000001'),
  1,
  'customer can read the order after staff verification'
);
select is(
  (select count(*)::integer from public.order_items where order_id = '72000000-0000-0000-0000-000000000001'),
  1,
  'customer can read items after staff verification'
);
select is(
  (select count(*)::integer from public.order_status_history where order_id = '72000000-0000-0000-0000-000000000001'),
  2,
  'customer can read status history after staff verification'
);

select * from finish();
rollback;
