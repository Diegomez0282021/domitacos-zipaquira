begin;

select plan(11);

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
  ('00000000-0000-0000-0000-000000000000', '74000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'sec-admin@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '74000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'sec-mesero@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '74000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'sec-client-a@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '74000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', 'sec-client-b@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

alter table public.profiles disable trigger profiles_prevent_role_escalation;
insert into public.profiles (id, full_name, role)
values
  ('74000000-0000-0000-0000-000000000001', 'Admin Seguridad', 'admin'),
  ('74000000-0000-0000-0000-000000000002', 'Mesero Seguridad', 'mesero'),
  ('74000000-0000-0000-0000-000000000003', 'Cliente Seguridad A', 'client'),
  ('74000000-0000-0000-0000-000000000004', 'Cliente Seguridad B', 'client')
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
    '84000000-0000-0000-0000-000000000001', '74000000-0000-0000-0000-000000000003',
    'delivery', 'Cliente Seguridad A', '3000000011', 'Calle 11', 'cash', 10000, 0, 10000, 'pending',
    null, null, now() - interval '1 minute', now() - interval '31 minutes'
  ),
  (
    '84000000-0000-0000-0000-000000000002', '74000000-0000-0000-0000-000000000004',
    'delivery', 'Cliente Seguridad B', '3000000012', 'Calle 12', 'cash', 10000, 0, 10000, 'pending',
    null, null, now() - interval '1 minute', now() - interval '31 minutes'
  ),
  (
    '84000000-0000-0000-0000-000000000003', '74000000-0000-0000-0000-000000000003',
    'delivery', 'Cliente Seguridad A', '3000000011', 'Calle 11', 'cash', 10000, 0, 10000, 'pending',
    null, null, now() + interval '20 minutes', now() - interval '5 minutes'
  )
on conflict (id) do nothing;

set local role authenticated;

-- ── S1: perfiles ────────────────────────────────────────────────────────────
select set_config('request.jwt.claim.sub', '74000000-0000-0000-0000-000000000002', true);

select is(
  (
    select count(*)::integer
      from public.profiles
     where id in (
       '74000000-0000-0000-0000-000000000001',
       '74000000-0000-0000-0000-000000000002',
       '74000000-0000-0000-0000-000000000003',
       '74000000-0000-0000-0000-000000000004'
     )
  ),
  1,
  'staff only sees their own profile'
);

select is(
  (
    select count(*)::integer
      from public.profiles
     where id = '74000000-0000-0000-0000-000000000003'
  ),
  0,
  'staff cannot read client profiles'
);

select set_config('request.jwt.claim.sub', '74000000-0000-0000-0000-000000000003', true);

select is(
  (
    select count(*)::integer
      from public.profiles
     where id in (
       '74000000-0000-0000-0000-000000000001',
       '74000000-0000-0000-0000-000000000002',
       '74000000-0000-0000-0000-000000000003',
       '74000000-0000-0000-0000-000000000004'
     )
  ),
  1,
  'client only sees their own profile'
);

select is(
  (
    select count(*)::integer
      from public.profiles
     where id = '74000000-0000-0000-0000-000000000004'
  ),
  0,
  'client cannot read another client profile'
);

select set_config('request.jwt.claim.sub', '74000000-0000-0000-0000-000000000001', true);

select is(
  (
    select count(*)::integer
      from public.profiles
     where id in (
       '74000000-0000-0000-0000-000000000001',
       '74000000-0000-0000-0000-000000000002',
       '74000000-0000-0000-0000-000000000003',
       '74000000-0000-0000-0000-000000000004'
     )
  ),
  4,
  'admin can list all profiles for team management and metrics'
);

-- ── S10: limpieza de expirados acotada ──────────────────────────────────────
select set_config('request.jwt.claim.sub', '74000000-0000-0000-0000-000000000004', true);

select is(
  public.cleanup_expired_orders(),
  1,
  'client cleanup deletes only their own expired order'
);

select set_config('request.jwt.claim.sub', '74000000-0000-0000-0000-000000000001', true);

select is(
  (
    select count(*)::integer
      from public.orders
     where id = '84000000-0000-0000-0000-000000000001'
  ),
  1,
  'client cleanup cannot delete another customer expired order'
);

select is(
  (
    select count(*)::integer
      from public.orders
     where id = '84000000-0000-0000-0000-000000000003'
  ),
  1,
  'cleanup preserves unexpired orders'
);

select is(
  public.cleanup_expired_orders(),
  1,
  'admin cleanup can delete any expired order'
);

select is(
  (
    select count(*)::integer
      from public.orders
     where id = '84000000-0000-0000-0000-000000000001'
  ),
  0,
  'expired order is gone after admin cleanup'
);

select set_config('request.jwt.claim.sub', '74000000-0000-0000-0000-000000000003', true);

select is(
  public.cleanup_expired_orders(),
  0,
  'client cleanup leaves their unexpired order untouched'
);

select * from finish();
rollback;
