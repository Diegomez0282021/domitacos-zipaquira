-- ============================================================================
-- DomiTacos · Endurecimiento de seguridad (S1 y S10 de la auditoría)
--
-- Aplicar después de 20261223000800_waiter_direct_serve.sql.
--
-- S1 · Privacidad de perfiles:
--   Antes cualquier miembro del personal podía leer todos los perfiles,
--   incluidos los de clientes. Ahora cada usuario lee solo su propio perfil y
--   únicamente admin/superadmin pueden listar el resto (necesario para
--   vincular cuentas del equipo y contar clientes registrados).
--
-- S10 · Limpieza de pedidos expirados:
--   cleanup_expired_orders() se podía ejecutar como cualquier usuario y
--   borraba pedidos expirados de terceros. Ahora un usuario autenticado solo
--   limpia sus propios pedidos; admin/superadmin y el job de pg_cron (sin JWT)
--   conservan la limpieza global. La cancelación propia sigue disponible vía
--   cancel_my_pending_order().
-- ============================================================================

-- ── S1 · Perfiles: lectura propia o administración ──────────────────────────
drop policy if exists profiles_select_self on public.profiles;
drop policy if exists profiles_select_scoped on public.profiles;

create policy profiles_select_scoped on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

-- ── S10 · Limpieza acotada al dueño para usuarios no administradores ────────
create or replace function public.cleanup_expired_orders()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer := 0;
begin
  delete from public.orders
   where customer_id is not null
     and whatsapp_confirmed_by is null
     and status = 'pending'
     and confirmation_expires_at is not null
     and confirmation_expires_at <= now()
     and (
       v_uid is null
       or public.is_admin()
       or customer_id = v_uid
     );

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.cleanup_expired_orders()
  from public, anon, authenticated;
grant execute on function public.cleanup_expired_orders()
  to authenticated, service_role;

comment on function public.cleanup_expired_orders() is
  'Elimina pedidos pendientes expirados. Un usuario autenticado solo borra los propios; admin/superadmin y pg_cron (sin JWT) limpian todos.';
