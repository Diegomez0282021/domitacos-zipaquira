-- ============================================================================
-- DomiTacos · Moderación de reseñas y pedidos entregados pagados
--
-- Aplicar después de 20261211000100_payment_methods.sql:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
--     -f supabase/migrations/20261218000100_review_admin_paid_backfill.sql
--
-- Qué agrega:
--   · Los administradores pueden eliminar reseñas desde su panel.
--   · Los pedidos a domicilio ya entregados se consideran pagados para las
--     estadísticas y gráficas del administrador.
-- ============================================================================

-- ── Reseñas: eliminación solo para administradores ──────────────────────────
drop policy if exists reviews_delete on public.reviews;
create policy reviews_delete on public.reviews
  for delete to authenticated
  using (public.is_admin());

grant delete on public.reviews to authenticated;

-- ── Pedidos entregados por domiciliario: marcar como pagados ─────────────────
update public.orders
set paid_at = coalesce(updated_at, created_at)
where service_type = 'delivery'
  and status = 'delivered'
  and paid_at is null;
