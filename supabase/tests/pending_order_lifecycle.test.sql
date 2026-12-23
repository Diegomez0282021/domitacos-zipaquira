begin;

select plan(10);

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
  ('00000000-0000-0000-0000-000000000000', '76000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'life-client-a@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '76000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'life-client-b@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '76000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'life-admin@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

alter table public.profiles disable trigger profiles_prevent_role_escalation;
insert into public.profiles (id, full_name, role)
values
  ('76000000-0000-0000-0000-000000000001', 'Cliente Vida A', 'client'),
  ('76000000-0000-0000-0000-000000000002', 'Cliente Vida B', 'client'),
  ('76000000-0000-0000-0000-000000000003', 'Admin Vida', 'admin')
on conflict (id) do update
  set full_name = excluded.full_name,
      role = excluded.role;
alter table public.profiles enable trigger profiles_prevent_role_escalation;

insert into public.orders (
  id, customer_id, service_type, customer_name, phone, address,
  payment_method, subtotal, delivery_fee, total, status,
  whatsapp_confirmed_at, whatsapp_confirmed_by, confirmation_expires_at, created_at
)
values
  (
    '86000000-0000-0000-0000-000000000001', '76000000-0000-0000-0000-000000000001',
    'delivery', 'Cliente A', '3000000001', 'Calle 1', 'cash', 10000, 0, 10000, 'pending',
    null, null, now() + interval '20 minutes', now() - interval '5 minutes'
  ),
  (
    '86000000-0000-0000-0000-000000000002', '76000000-0000-0000-0000-000000000001',
    'delivery', 'Cliente A', '3000000001', 'Calle 1', 'cash', 10000, 0, 10000, 'pending',
    null, null, now() - interval '1 minute', now()
  ),
  (
    '86000000-0000-0000-0000-000000000003', '76000000-0000-0000-0000-000000000001',
    'delivery', 'Cliente A', '3000000001', 'Calle 1', 'cash', 10000, 0, 10000, 'pending',
    now() - interval '9 minutes', '76000000-0000-0000-0000-000000000003',
    now() + interval '20 minutes', now() - interval '10 minutes'
  ),
  (
    '86000000-0000-0000-0000-000000000004', '76000000-0000-0000-0000-000000000002',
    'delivery', 'Cliente B', '3000000002', 'Calle 2', 'cash', 10000, 0, 10000, 'pending',
    null, null, now() + interval '20 minutes', now() - interval '4 minutes'
  )
on conflict (id) do nothing;

select ok(
  exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'orders'
       and column_name = 'confirmation_expires_at'
  ),
  'orders has the confirmation window column'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '76000000-0000-0000-0000-000000000001', true);

select is(
  public.get_my_pending_order()->'order'->>'id',
  '86000000-0000-0000-0000-000000000001',
  'recovery skips the expired pending order'
);

select is(
  public.cancel_my_pending_order('86000000-0000-0000-0000-000000000004'),
  false,
  'a client cannot cancel another customer order'
);

select throws_ok(
  $$ select public.cancel_my_pending_order('86000000-0000-0000-0000-000000000003') $$,
  '23514',
  'El pedido ya fue confirmado; contacta al restaurante',
  'a confirmed order cannot be cancelled'
);

select is(
  public.cancel_my_pending_order('86000000-0000-0000-0000-000000000001'),
  true,
  'a client cancels their unconfirmed pending order'
);

select is(
  (select count(*)::integer from public.orders where id = '86000000-0000-0000-0000-000000000001'),
  0,
  'the cancelled order is deleted'
);

select set_config('request.jwt.claim.sub', '76000000-0000-0000-0000-000000000003', true);

select throws_ok(
  $$ select * from public.confirm_order_whatsapp('86000000-0000-0000-0000-000000000002') $$,
  '23514',
  'El pedido expiró. Pídele al cliente que lo cree de nuevo.',
  'an expired order cannot be confirmed'
);

select lives_ok(
  $$ select * from public.confirm_order_whatsapp('86000000-0000-0000-0000-000000000004') $$,
  'a pending order can be confirmed before it expires'
);

select is(
  public.cleanup_expired_orders(),
  1,
  'cleanup deletes only the expired unconfirmed order'
);

select is(
  (select count(*)::integer from public.orders where id = '86000000-0000-0000-0000-000000000002'),
  0,
  'the expired order is gone after cleanup'
);

select * from finish();
rollback;
