begin;

select plan(112);

-- Los tests de place_order necesitan un horario abierto para los pedidos a
-- domicilio; se restaura el estado original al cerrar la transacción.
update public.branches
   set hours = 'Lunes a domingo||00:00 – 24:00';

-- ============================================================================
-- Fixtures
-- ============================================================================
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('00000000-0000-0000-0000-000000000000', '81000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'ord-client-a@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '81000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'ord-client-b@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '81000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'ord-admin@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '81000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', 'ord-kitchen@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '81000000-0000-0000-0000-000000000005', 'authenticated', 'authenticated', 'ord-mesero@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '81000000-0000-0000-0000-000000000006', 'authenticated', 'authenticated', 'ord-delivery@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', '81000000-0000-0000-0000-000000000007', 'authenticated', 'authenticated', 'ord-superadmin@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

alter table public.profiles disable trigger profiles_prevent_role_escalation;
insert into public.profiles (id, full_name, role)
values
  ('81000000-0000-0000-0000-000000000001', 'Cliente A', 'client'),
  ('81000000-0000-0000-0000-000000000002', 'Cliente B', 'client'),
  ('81000000-0000-0000-0000-000000000003', 'Admin Órdenes', 'admin'),
  ('81000000-0000-0000-0000-000000000004', 'Cocina Órdenes', 'kitchen'),
  ('81000000-0000-0000-0000-000000000005', 'Mesero Órdenes', 'mesero'),
  ('81000000-0000-0000-0000-000000000006', 'Domiciliario Órdenes', 'delivery'),
  ('81000000-0000-0000-0000-000000000007', 'Superadmin Órdenes', 'superadmin')
on conflict (id) do update
  set full_name = excluded.full_name,
      role = excluded.role;
alter table public.profiles enable trigger profiles_prevent_role_escalation;

-- Pedidos de apoyo con created_at anterior para que la recuperación elija
-- primero los pedidos creados por las RPC durante la prueba.
insert into public.orders (
  id, customer_id, service_type, table_number, customer_name, phone,
  address, address_latitude, address_longitude, payment_method,
  subtotal, delivery_fee, total, status, created_at, updated_at
)
values
  ('82000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000001', 'delivery', null, 'Cliente A', '3001110001', 'Calle 1 # 1-01, Zipaquirá', 5.0, -74.0, 'cash', 10000, 0, 10000, 'pending', now() - interval '20 minutes', now() - interval '20 minutes'),
  ('82000000-0000-0000-0000-000000000002', '81000000-0000-0000-0000-000000000002', 'delivery', null, 'Cliente B', '3001110002', 'Calle 2 # 2-02, Zipaquirá', 5.0, -74.0, 'cash', 10000, 0, 10000, 'pending', now() - interval '19 minutes', now() - interval '19 minutes'),
  ('82000000-0000-0000-0000-000000000003', '81000000-0000-0000-0000-000000000001', 'dine_in', 1, 'Cliente A', '3001110001', 'Mesa 1', null, null, 'cash', 10000, 0, 10000, 'pending', now() - interval '18 minutes', now() - interval '18 minutes'),
  ('82000000-0000-0000-0000-000000000004', '81000000-0000-0000-0000-000000000002', 'dine_in', 2, 'Cliente B', '3001110002', 'Mesa 2', null, null, 'cash', 10000, 0, 10000, 'pending', now() - interval '17 minutes', now() - interval '17 minutes'),
  ('82000000-0000-0000-0000-000000000005', '81000000-0000-0000-0000-000000000001', 'dine_in', 3, 'Cliente A', '3001110001', 'Mesa 3', null, null, 'cash', 10000, 0, 10000, 'pending', now() - interval '16 minutes', now() - interval '16 minutes'),
  ('82000000-0000-0000-0000-000000000006', '81000000-0000-0000-0000-000000000002', 'dine_in', 6, 'Cliente B', '3001110002', 'Mesa 6', null, null, 'cash', 10000, 0, 10000, 'pending', now() - interval '15 minutes', now() - interval '15 minutes');

create temporary table rpc_result (payload jsonb);
create temporary table first_place (payload jsonb);
create temporary table mesero_place (payload jsonb);
grant all on rpc_result, first_place, mesero_place to authenticated;

-- ============================================================================
-- A. Esquema, permisos y triggers
-- ============================================================================
select ok(
  to_regprocedure('public.update_order_status(uuid, public.order_status, text, timestamptz, integer, text)') is not null,
  'update_order_status RPC exists with concurrency, branch and idempotency parameters'
);
select ok(
  coalesce(has_function_privilege(
    'authenticated',
    to_regprocedure('public.update_order_status(uuid, public.order_status, text, timestamptz, integer, text)')::oid,
    'EXECUTE'
  ), false),
  'authenticated role can execute update_order_status'
);
select ok(
  not coalesce(has_function_privilege(
    'anon',
    to_regprocedure('public.update_order_status(uuid, public.order_status, text, timestamptz, integer, text)')::oid,
    'EXECUTE'
  ), false),
  'anon role cannot execute update_order_status'
);
select ok(
  to_regprocedure('public.place_order(public.service_type, integer, text, text, text, text, numeric, numeric, public.payment_method, integer, integer, jsonb, text, text, text)') is not null,
  'place_order exposes the 15-argument branch-scoped idempotent signature'
);
select ok(
  coalesce(has_function_privilege(
    'authenticated',
    to_regprocedure('public.place_order(public.service_type, integer, text, text, text, text, numeric, numeric, public.payment_method, integer, integer, jsonb, text, text, text)')::oid,
    'EXECUTE'
  ), false),
  'authenticated role can execute place_order'
);
select ok(
  not coalesce(has_function_privilege(
    'anon',
    to_regprocedure('public.place_order(public.service_type, integer, text, text, text, text, numeric, numeric, public.payment_method, integer, integer, jsonb, text, text, text)')::oid,
    'EXECUTE'
  ), false),
  'anon role cannot execute place_order'
);
select ok(
  to_regprocedure('public.get_my_pending_order(text)') is not null,
  'get_my_pending_order recovery RPC exists'
);
select ok(
  coalesce(has_function_privilege(
    'authenticated',
    to_regprocedure('public.get_my_pending_order(text)')::oid,
    'EXECUTE'
  ), false),
  'authenticated role can execute get_my_pending_order'
);
select ok(
  not coalesce(has_function_privilege(
    'anon',
    to_regprocedure('public.get_my_pending_order(text)')::oid,
    'EXECUTE'
  ), false),
  'anon role cannot execute get_my_pending_order'
);
select ok(
  not has_table_privilege('authenticated', 'public.orders', 'UPDATE'),
  'authenticated role has no table-level UPDATE grant on orders'
);
select ok(
  not has_column_privilege('authenticated', 'public.orders', 'status', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.orders', 'courier', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.orders', 'paid_at', 'UPDATE'),
  'authenticated role cannot directly update status, courier or paid_at columns'
);
select is(
  (select count(*)::integer
     from pg_policies
    where schemaname = 'public'
      and tablename = 'orders'
      and policyname = 'orders_update'),
  0,
  'orders_update policy is removed'
);
select is(
  (select count(*)::integer
     from information_schema.columns
    where table_schema = 'public'
      and table_name = 'orders'
      and column_name in ('version', 'idempotency_key', 'created_by')),
  3,
  'orders has version, idempotency_key and created_by columns'
);
select ok(
  exists (
    select 1 from pg_constraint
     where conname = 'orders_idempotency_key_key'
       and conrelid = 'public.orders'::regclass
  ),
  'orders.idempotency_key has a unique constraint'
);
select ok(
  exists (
    select 1 from pg_trigger
     where tgname = 'orders_status_transition_guard'
       and tgrelid = 'public.orders'::regclass
  ),
  'database trigger guards order status transitions'
);
select ok(
  exists (
    select 1 from pg_trigger
     where tgname = 'orders_bump_version'
       and tgrelid = 'public.orders'::regclass
  ),
  'database trigger bumps orders.version on updates'
);
select ok(
  not coalesce(has_function_privilege(
    'authenticated',
    to_regprocedure('public.order_status_transition_allowed(public.service_type, public.order_status, public.order_status, public.app_role)')::oid,
    'EXECUTE'
  ), false),
  'internal state machine helper is not executable by authenticated clients'
);

-- Defensa en profundidad: incluso un UPDATE directo con permisos de tabla
-- (aquí como owner, saltando los GRANT de authenticated) es rechazado por el
-- trigger si la transición no está permitida para el rol autenticado.
select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000004', true);
select throws_ok(
  $$ update public.orders
        set status = 'delivered'
      where id = '82000000-0000-0000-0000-000000000006' $$,
  '23514',
  null::text,
  'status trigger rejects a direct invalid transition even without REST grants'
);
select is(
  (select status::text from public.orders where id = '82000000-0000-0000-0000-000000000006'),
  'pending',
  'rejected direct transition leaves the order unchanged'
);

-- ============================================================================
-- B. Clientes: sin escrituras directas ni acceso a pedidos ajenos
-- ============================================================================
set local role authenticated;
select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000001', true);

select throws_ok(
  $$ update public.orders set status = 'ready' where id = '82000000-0000-0000-0000-000000000001' $$,
  '42501',
  null::text,
  'client cannot update order status through the REST table endpoint'
);
select throws_ok(
  $$ update public.orders set courier = 'Cliente' where id = '82000000-0000-0000-0000-000000000001' $$,
  '42501',
  null::text,
  'client cannot update courier through the REST table endpoint'
);
select throws_ok(
  $$ update public.orders set paid_at = now() where id = '82000000-0000-0000-0000-000000000001' $$,
  '42501',
  null::text,
  'client cannot update paid_at through the REST table endpoint'
);
select throws_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000001'::uuid, 'ready'::public.order_status) $$,
  '42501',
  'No tienes permiso para cambiar el estado del pedido',
  'client role cannot change order status through the RPC'
);
select is(
  (select count(*)::integer from public.orders where id = '82000000-0000-0000-0000-000000000001'),
  0,
  'client cannot directly read their own unverified order'
);

select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000002', true);
select is(
  (select count(*)::integer from public.orders where id = '82000000-0000-0000-0000-000000000001'),
  0,
  'client B cannot read client A orders'
);
select throws_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000001'::uuid, 'ready'::public.order_status) $$,
  '42501',
  'No tienes permiso para cambiar el estado del pedido',
  'client B cannot change client A order status'
);

-- ============================================================================
-- C. Cocina: pending ↔ ready, sin saltos ni otros estados
-- ============================================================================
select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000004', true);

delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000001'::uuid, 'ready'::public.order_status);
select is((select payload->>'status' from rpc_result), 'ready', 'kitchen marks a pending delivery order as ready');
select is((select payload->>'applied' from rpc_result), 'true', 'first transition reports applied true');
select is((select payload->>'version' from rpc_result), '2', 'first transition bumps the order version to 2');

-- Reintento con la versión anterior: el mismo estado destino es un no-op idempotente.
delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000001'::uuid, 'ready'::public.order_status, null, null, 1);
select is((select payload->>'status' from rpc_result), 'ready', 'repeated ready call returns the ready state');
select is((select payload->>'applied' from rpc_result), 'false', 'repeated ready call reports applied false');
select is((select payload->>'version' from rpc_result), '2', 'repeated ready call does not bump the version');
select is(
  (select count(*)::integer from public.order_status_history where order_id = '82000000-0000-0000-0000-000000000001'),
  2,
  'repeated ready call does not duplicate status history'
);
select throws_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000001'::uuid, 'picked_up'::public.order_status) $$,
  '23514',
  null::text,
  'kitchen cannot move a ready order to picked_up'
);
select throws_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000001'::uuid, 'delivered'::public.order_status) $$,
  '23514',
  null::text,
  'kitchen cannot mark an order delivered'
);

delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000002'::uuid, 'ready'::public.order_status);
select is((select payload->>'status' from rpc_result), 'ready', 'kitchen can mark a second pending delivery order as ready');
delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000002'::uuid, 'pending'::public.order_status);
select is((select payload->>'status' from rpc_result), 'pending', 'kitchen can send a ready order back to pending');
delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000002'::uuid, 'ready'::public.order_status);
select is((select payload->>'status' from rpc_result), 'ready', 'kitchen can mark the reverted order ready again');
select throws_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000002'::uuid, 'delivered'::public.order_status) $$,
  '23514',
  null::text,
  'delivery orders cannot jump from ready to delivered'
);

delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000003'::uuid, 'ready'::public.order_status);
select is((select payload->>'status' from rpc_result), 'ready', 'kitchen marks a dine-in order ready');

delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000004'::uuid, 'ready'::public.order_status);
select is((select payload->>'status' from rpc_result), 'ready', 'kitchen marks a second dine-in order ready');

-- ============================================================================
-- D. Domiciliario: ready → picked_up → on_the_way → delivered (solo delivery)
-- ============================================================================
select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000006', true);

delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000001'::uuid, 'picked_up'::public.order_status, 'Juan', null, 2);
select is((select payload->>'status' from rpc_result), 'picked_up', 'courier picks up a ready delivery order');
select is((select payload->>'courier' from rpc_result), 'Juan', 'courier name is persisted with the pickup');
select is((select payload->>'version' from rpc_result), '3', 'pickup bumps the version to 3');
select throws_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000001'::uuid, 'delivered'::public.order_status, 'Juan') $$,
  '23514',
  null::text,
  'delivery order cannot jump from picked_up to delivered'
);
delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000001'::uuid, 'on_the_way'::public.order_status, 'Juan', null, 3);
select is((select payload->>'status' from rpc_result), 'on_the_way', 'courier starts the route');
delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000001'::uuid, 'delivered'::public.order_status, 'Juan', now(), 4);
select is((select payload->>'status' from rpc_result), 'delivered', 'courier delivers an on_the_way order');
select is((select payload->>'paid_at' is not null from rpc_result), true, 'delivery records paid_at when delivered');
select is((select payload->>'version' from rpc_result), '5', 'delivery bumps the version to 5');

delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000001'::uuid, 'delivered'::public.order_status, 'Juan', now(), 4);
select is((select payload->>'applied' from rpc_result), 'false', 'repeated delivered call is an idempotent no-op');
select is((select payload->>'version' from rpc_result), '5', 'repeated delivered call keeps the version at 5');
select throws_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000001'::uuid, 'on_the_way'::public.order_status, 'Juan') $$,
  '23514',
  null::text,
  'delivered is a terminal state'
);
select throws_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000005'::uuid, 'ready'::public.order_status) $$,
  '23514',
  null::text,
  'courier cannot mark an order ready'
);
select throws_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000003'::uuid, 'picked_up'::public.order_status) $$,
  '23514',
  null::text,
  'courier cannot move a dine-in order to picked_up'
);

-- ============================================================================
-- E. Mesero: prepara pedidos (pending ↔ ready) y sirve mesas (ready → delivered)
-- ============================================================================
select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000005', true);

delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000004'::uuid, 'delivered'::public.order_status);
select is((select payload->>'status' from rpc_result), 'delivered', 'waiter serves a ready dine-in order');
select is((select payload->>'version' from rpc_result), '3', 'waiter delivery bumps the version to 3');
select lives_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000005'::uuid, 'ready'::public.order_status) $$,
  'waiter can move an order from pending to ready'
);
select throws_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000002'::uuid, 'delivered'::public.order_status) $$,
  '23514',
  null::text,
  'waiter cannot deliver a delivery order'
);
select throws_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000003'::uuid, 'delivered'::public.order_status, 'Mesero') $$,
  '22023',
  'Solo los pedidos a domicilio tienen domiciliario',
  'waiter cannot assign a courier to a dine-in order'
);
select is(
  (select status::text from public.orders where id = '82000000-0000-0000-0000-000000000003'),
  'ready',
  'rejected courier assignment leaves the dine-in order unchanged'
);
delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000006'::uuid, 'delivered'::public.order_status);
select is(
  (select payload->>'status' from rpc_result),
  'delivered',
  'waiter can serve a pending dine-in order directly'
);
select is(
  (select payload->>'version' from rpc_result),
  '2',
  'direct waiter serve bumps the version to 2'
);

-- ============================================================================
-- F. Admin: transiciones válidas, paid_at y versión optimista
-- ============================================================================
select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000003', true);

select throws_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000002'::uuid, 'delivered'::public.order_status) $$,
  '23514',
  null::text,
  'admin also respects the delivery state machine'
);
select throws_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000005'::uuid, 'ready'::public.order_status, null, now()) $$,
  '22023',
  'Solo un pedido entregado puede registrarse como pagado aquí',
  'paid_at is rejected when the target status is not delivered'
);

delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000005'::uuid, 'ready'::public.order_status, null, null, 1);
select is((select payload->>'status' from rpc_result), 'ready', 'admin marks a pending order ready with the expected version');

select throws_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000005'::uuid, 'pending'::public.order_status, null, null, 1) $$,
  '40001',
  'El pedido fue modificado por otra persona. Recarga e inténtalo de nuevo.',
  'stale expected version is rejected with a serialization error'
);
select is(
  (select status::text from public.orders where id = '82000000-0000-0000-0000-000000000005'),
  'ready',
  'stale concurrent update does not overwrite the newer status'
);

delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000002'::uuid, 'picked_up'::public.order_status, 'Admin Courier');
select is((select payload->>'status' from rpc_result), 'picked_up', 'admin can move a ready delivery order to picked_up');
delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000002'::uuid, 'on_the_way'::public.order_status);
select is((select payload->>'status' from rpc_result), 'on_the_way', 'admin can move a picked_up order to on_the_way');
delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000002'::uuid, 'delivered'::public.order_status, null, now());
select is((select payload->>'status' from rpc_result), 'delivered', 'admin can complete the delivery route');
select is(
  (select paid_at is not null from public.orders where id = '82000000-0000-0000-0000-000000000002'),
  true,
  'admin delivery stores paid_at on the order'
);
select throws_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000002'::uuid, 'ready'::public.order_status) $$,
  '23514',
  null::text,
  'admin cannot reopen a delivered order'
);

delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000003'::uuid, 'delivered'::public.order_status, null, now(), 2);
select is((select payload->>'status' from rpc_result), 'delivered', 'admin can deliver a ready dine-in order');
select is(
  (select paid_at is not null from public.orders where id = '82000000-0000-0000-0000-000000000003'),
  true,
  'admin dine-in delivery stores paid_at when supplied'
);
select throws_ok(
  $$ select public.update_order_status('82000000-0000-0000-0000-000000000005'::uuid, 'picked_up'::public.order_status) $$,
  '23514',
  null::text,
  'picked_up is not a valid dine-in state'
);

-- ============================================================================
-- G. Superadmin y creación idempotente de pedidos
-- ============================================================================
select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000007', true);
delete from rpc_result;
insert into rpc_result
select public.update_order_status('82000000-0000-0000-0000-000000000005'::uuid, 'pending'::public.order_status, null, null, 2);
select is((select payload->>'status' from rpc_result), 'pending', 'superadmin can apply valid transitions');

select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000001', true);

delete from rpc_result;
insert into rpc_result
select public.place_order(
  p_service_type => 'delivery',
  p_table_number => null,
  p_customer_name => 'Cliente A',
  p_phone => '3001110001',
  p_address => 'Calle 1 # 1-01, Zipaquirá',
  p_address_notes => '',
  p_address_latitude => 5.0,
  p_address_longitude => -74.0,
  p_payment_method => 'cash',
  p_tip => 0,
  p_eta_minutes => 38,
  p_items => jsonb_build_array(jsonb_build_object(
    'product_id', (select id from public.products where available order by sort_order limit 1),
    'quantity', 1,
    'notes', ''
  )),
  p_waiter => null,
  p_idempotency_key => 'client-idem-key-0001'
);
insert into first_place select payload from rpc_result;

select is((select payload->'order'->>'status' from rpc_result), 'pending', 'place_order creates a pending order');
select is((select payload->'order'->>'created_by' from rpc_result), '81000000-0000-0000-0000-000000000001', 'place_order records the creating user');
select is((select payload->'order'->>'customer_id' from rpc_result), '81000000-0000-0000-0000-000000000001', 'client order is owned by the authenticated customer');
select is((select payload->'order'->>'idempotency_key' from rpc_result), 'client-idem-key-0001', 'place_order persists the idempotency key');
select is((select jsonb_array_length(payload->'items') from rpc_result), 1, 'place_order returns the created item snapshot');
select ok((select (payload->'order'->>'subtotal')::integer > 0 from rpc_result), 'server computes the order subtotal');

-- Segundo intento (doble clic) con la misma clave y el mismo payload.
delete from rpc_result;
insert into rpc_result
select public.place_order(
  p_service_type => 'delivery',
  p_table_number => null,
  p_customer_name => 'Cliente A',
  p_phone => '3001110001',
  p_address => 'Calle 1 # 1-01, Zipaquirá',
  p_address_notes => '',
  p_address_latitude => 5.0,
  p_address_longitude => -74.0,
  p_payment_method => 'cash',
  p_tip => 0,
  p_eta_minutes => 38,
  p_items => jsonb_build_array(jsonb_build_object(
    'product_id', (select id from public.products where available order by sort_order limit 1),
    'quantity', 1,
    'notes', ''
  )),
  p_waiter => null,
  p_idempotency_key => 'client-idem-key-0001'
);
select is(
  (select payload->'order'->>'id' from rpc_result),
  (select payload->'order'->>'id' from first_place),
  'double click returns the first order id'
);
select is(
  (select payload->'order'->>'code' from rpc_result),
  (select payload->'order'->>'code' from first_place),
  'double click returns the first order code'
);
select is((select jsonb_array_length(payload->'items') from rpc_result), 1, 'double click returns the original items');

-- Tercer intento (triple clic).
delete from rpc_result;
insert into rpc_result
select public.place_order(
  p_service_type => 'delivery',
  p_table_number => null,
  p_customer_name => 'Cliente A',
  p_phone => '3001110001',
  p_address => 'Calle 1 # 1-01, Zipaquirá',
  p_address_notes => '',
  p_address_latitude => 5.0,
  p_address_longitude => -74.0,
  p_payment_method => 'cash',
  p_tip => 0,
  p_eta_minutes => 38,
  p_items => jsonb_build_array(jsonb_build_object(
    'product_id', (select id from public.products where available order by sort_order limit 1),
    'quantity', 1,
    'notes', ''
  )),
  p_waiter => null,
  p_idempotency_key => 'client-idem-key-0001'
);
select is(
  (select payload->'order'->>'id' from rpc_result),
  (select payload->'order'->>'id' from first_place),
  'triple click returns the first order id'
);

reset role;
select is(
  (select count(*)::integer from public.orders where idempotency_key = 'client-idem-key-0001'),
  1,
  'double and triple click create only one order in the database'
);
select is(
  (select count(*)::integer
     from public.order_items oi
     join public.orders o on o.id = oi.order_id
    where o.idempotency_key = 'client-idem-key-0001'),
  1,
  'retries do not duplicate order items'
);
select is(
  (select count(*)::integer
     from public.order_status_history h
     join public.orders o on o.id = h.order_id
    where o.idempotency_key = 'client-idem-key-0001'),
  1,
  'retries do not duplicate status history'
);
set local role authenticated;

-- Reintento con la misma clave pero distinto payload: devuelve el primero.
delete from rpc_result;
insert into rpc_result
select public.place_order(
  p_service_type => 'delivery',
  p_table_number => null,
  p_customer_name => 'Cliente A',
  p_phone => '3001110001',
  p_address => 'Calle 1 # 1-01, Zipaquirá',
  p_address_notes => '',
  p_address_latitude => 5.0,
  p_address_longitude => -74.0,
  p_payment_method => 'cash',
  p_tip => 0,
  p_eta_minutes => 38,
  p_items => jsonb_build_array(jsonb_build_object(
    'product_id', (select id from public.products where available order by sort_order limit 1),
    'quantity', 3,
    'notes', 'otra nota'
  )),
  p_waiter => null,
  p_idempotency_key => 'client-idem-key-0001'
);
select is(
  (select payload->'order'->>'id' from rpc_result),
  (select payload->'order'->>'id' from first_place),
  'same key with another payload still returns the first order'
);
select is(
  (select payload->'order'->>'total' from rpc_result),
  (select payload->'order'->>'total' from first_place),
  'replay keeps the original order totals'
);
select is((select jsonb_array_length(payload->'items') from rpc_result), 1, 'replay keeps the original item snapshot');

select throws_ok(
  $$ select public.place_order(
       p_service_type => 'delivery', p_table_number => null,
       p_customer_name => 'Cliente A', p_phone => '3001110001',
       p_address => 'Calle 1 # 1-01, Zipaquirá', p_address_notes => '',
       p_address_latitude => 5.0, p_address_longitude => -74.0,
       p_payment_method => 'cash', p_tip => 0, p_eta_minutes => 38,
       p_items => '[{"product_id":"pastor","quantity":1,"notes":""}]'::jsonb,
       p_waiter => null, p_idempotency_key => null
     ) $$,
  '22023',
  'El pedido requiere una clave de idempotencia válida',
  'place_order rejects a missing idempotency key'
);
select throws_ok(
  $$ select public.place_order(
       p_service_type => 'delivery', p_table_number => null,
       p_customer_name => 'Cliente A', p_phone => '3001110001',
       p_address => 'Calle 1 # 1-01, Zipaquirá', p_address_notes => '',
       p_address_latitude => 5.0, p_address_longitude => -74.0,
       p_payment_method => 'cash', p_tip => 0, p_eta_minutes => 38,
       p_items => '[{"product_id":"pastor","quantity":1,"notes":""}]'::jsonb,
       p_waiter => null, p_idempotency_key => 'short'
     ) $$,
  '22023',
  'El pedido requiere una clave de idempotencia válida',
  'place_order rejects an idempotency key shorter than 8 characters'
);

-- Otro cliente no puede apropiarse de la clave de otro.
select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000002', true);
select throws_ok(
  $$ select public.place_order(
       p_service_type => 'delivery', p_table_number => null,
       p_customer_name => 'Cliente B', p_phone => '3001110002',
       p_address => 'Calle 2 # 2-02, Zipaquirá', p_address_notes => '',
       p_address_latitude => 5.0, p_address_longitude => -74.0,
       p_payment_method => 'cash', p_tip => 0, p_eta_minutes => 38,
       p_items => '[{"product_id":"pastor","quantity":1,"notes":""}]'::jsonb,
       p_waiter => null, p_idempotency_key => 'client-idem-key-0001'
     ) $$,
  '42501',
  'La clave de idempotencia no pertenece a este usuario',
  'another client cannot replay or steal someone else idempotency key'
);

-- Comanda de mesero con clave estable.
select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000005', true);
delete from rpc_result;
insert into rpc_result
select public.place_order(
  p_service_type => 'dine_in',
  p_table_number => 5,
  p_customer_name => 'Mesa 5',
  p_phone => '',
  p_address => 'Mesa 5',
  p_address_notes => '',
  p_address_latitude => null,
  p_address_longitude => null,
  p_payment_method => 'cash',
  p_tip => 0,
  p_eta_minutes => 22,
  p_items => jsonb_build_array(jsonb_build_object(
    'product_id', (select id from public.products where available order by sort_order limit 1),
    'quantity', 1,
    'notes', ''
  )),
  p_waiter => 'Ana',
  p_idempotency_key => 'mesero-idem-key-0001'
);
insert into mesero_place select payload from rpc_result;
select is((select payload->'order'->>'status' from rpc_result), 'pending', 'waiter can create a table order with an idempotency key');
select is((select payload->'order'->>'customer_id' from rpc_result), null::text, 'waiter-created orders keep no customer owner');
select is((select payload->'order'->>'created_by' from rpc_result), '81000000-0000-0000-0000-000000000005', 'waiter-created orders record the waiter as creator');
select is((select payload->'order'->>'waiter' from rpc_result), 'Ana', 'waiter name is persisted');

delete from rpc_result;
insert into rpc_result
select public.place_order(
  p_service_type => 'dine_in',
  p_table_number => 5,
  p_customer_name => 'Mesa 5',
  p_phone => '',
  p_address => 'Mesa 5',
  p_address_notes => '',
  p_address_latitude => null,
  p_address_longitude => null,
  p_payment_method => 'cash',
  p_tip => 0,
  p_eta_minutes => 22,
  p_items => jsonb_build_array(jsonb_build_object(
    'product_id', (select id from public.products where available order by sort_order limit 1),
    'quantity', 1,
    'notes', ''
  )),
  p_waiter => 'Ana',
  p_idempotency_key => 'mesero-idem-key-0001'
);
select is(
  (select payload->'order'->>'id' from rpc_result),
  (select payload->'order'->>'id' from mesero_place),
  'waiter double send returns the first comanda id'
);
reset role;
select is(
  (select count(*)::integer from public.orders where idempotency_key = 'mesero-idem-key-0001'),
  1,
  'waiter double send creates only one comanda'
);
set local role authenticated;

-- Otro miembro del personal habilitado para crear pedidos tampoco puede
-- reutilizar la clave del mesero.
select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000003', true);
select throws_ok(
  $$ select public.place_order(
       p_service_type => 'dine_in', p_table_number => 5,
       p_customer_name => 'Mesa 5', p_phone => '',
       p_address => 'Mesa 5', p_address_notes => '',
       p_address_latitude => null, p_address_longitude => null,
       p_payment_method => 'cash', p_tip => 0, p_eta_minutes => 22,
       p_items => '[{"product_id":"pastor","quantity":1,"notes":""}]'::jsonb,
       p_waiter => 'Admin', p_idempotency_key => 'mesero-idem-key-0001'
     ) $$,
  '42501',
  'La clave de idempotencia no pertenece a este usuario',
  'another staff member cannot replay the waiter idempotency key'
);

-- Las validaciones previas de place_order siguen vigentes.
select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000001', true);
select throws_ok(
  $$ select public.place_order(
       p_service_type => 'delivery', p_table_number => null,
       p_customer_name => 'Cliente A', p_phone => '3001110001',
       p_address => 'Calle 1 # 1-01, Zipaquirá', p_address_notes => '',
       p_address_latitude => null, p_address_longitude => null,
       p_payment_method => 'cash', p_tip => 0, p_eta_minutes => 38,
       p_items => '[{"product_id":"pastor","quantity":1,"notes":""}]'::jsonb,
       p_waiter => null, p_idempotency_key => 'client-idem-key-0002'
     ) $$,
  '22023',
  'La entrega requiere una ubicación seleccionada en Zipaquirá',
  'delivery still requires a location inside Zipaquirá'
);
select throws_ok(
  $$ select public.place_order(
       p_service_type => 'delivery', p_table_number => null,
       p_customer_name => 'Cliente A', p_phone => '12',
       p_address => 'Calle 1 # 1-01, Zipaquirá', p_address_notes => '',
       p_address_latitude => 5.0, p_address_longitude => -74.0,
       p_payment_method => 'cash', p_tip => 0, p_eta_minutes => 38,
       p_items => '[{"product_id":"pastor","quantity":1,"notes":""}]'::jsonb,
       p_waiter => null, p_idempotency_key => 'client-idem-key-0003'
     ) $$,
  '22023',
  'El pedido requiere un teléfono válido para verificación por WhatsApp',
  'client orders still require a valid phone for WhatsApp verification'
);

-- ============================================================================
-- H. Recuperación del pedido pendiente propio
-- ============================================================================
select is(
  public.get_my_pending_order('zipaquira-centro')->'order'->>'id',
  (select payload->'order'->>'id' from first_place),
  'client recovers their latest pending own order'
);
select is(
  jsonb_array_length(public.get_my_pending_order('zipaquira-centro')->'items'),
  1,
  'recovered pending order includes its items'
);
select is(
  (select count(*)::integer
     from public.orders
    where id = (select (payload->'order'->>'id')::uuid from first_place)),
  0,
  'recovery RPC does not weaken the direct WhatsApp RLS gate'
);

select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000002', true);
select is(
  public.get_my_pending_order('zipaquira-centro'),
  null::jsonb,
  'client B cannot recover client A pending order'
);

select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000005', true);
select is(
  public.get_my_pending_order('zipaquira-centro'),
  null::jsonb,
  'staff recovery only returns orders owned as a customer'
);

select set_config('request.jwt.claim.sub', '', true);
select is(
  public.get_my_pending_order('zipaquira-centro'),
  null::jsonb,
  'recovery returns null without an authenticated session'
);

-- Al entregar el pedido más reciente, la recuperación devuelve el siguiente
-- pedido propio pendiente y nunca un pedido entregado.
select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000003', true);
select public.update_order_status((select (payload->'order'->>'id')::uuid from first_place), 'ready'::public.order_status);
select public.update_order_status((select (payload->'order'->>'id')::uuid from first_place), 'picked_up'::public.order_status);
select public.update_order_status((select (payload->'order'->>'id')::uuid from first_place), 'on_the_way'::public.order_status);
select public.update_order_status((select (payload->'order'->>'id')::uuid from first_place), 'delivered'::public.order_status);

select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000001', true);
select is(
  public.get_my_pending_order('zipaquira-centro')->'order'->>'id',
  '82000000-0000-0000-0000-000000000005',
  'recovery skips delivered orders and returns the next pending own order'
);

-- I. place_order rechaza pedidos a domicilio fuera del horario de la sucursal.
reset role;
update public.branches
   set hours = 'Lunes a domingo||00:00 – 1:00';
set local role authenticated;
select set_config('request.jwt.claim.sub', '81000000-0000-0000-0000-000000000001', true);

select throws_ok(
  $$ select public.place_order(
    p_service_type => 'delivery', p_table_number => null,
    p_customer_name => 'Cliente A', p_phone => '3001110001',
    p_address => 'Calle 1 # 1-01, Zipaquirá', p_address_notes => '',
    p_address_latitude => 5.0, p_address_longitude => -74.0,
    p_payment_method => 'cash', p_tip => 0, p_eta_minutes => 38,
    p_items => jsonb_build_array(jsonb_build_object(
      'product_id', (select id from public.products where available order by sort_order limit 1),
      'quantity', 1,
      'notes', ''
    )),
    p_waiter => null, p_idempotency_key => 'closed-hours-key-0001'
  ) $$,
  '22023',
  'Los domicilios están cerrados en este momento.',
  'place_order rejects a delivery order outside the branch hours'
);

select * from finish();
rollback;
