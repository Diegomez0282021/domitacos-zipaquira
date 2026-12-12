-- ============================================================================
-- DomiTacos · Métodos de pago del checkout
--
-- Migración ADITIVA (no borra ni modifica registros existentes).
-- El frontend permite elegir Nequi, Daviplata, Bancolombia, Llaves y Efectivo,
-- pero el enum original solo tenía 'cash' y 'card'. Sin estos valores, la RPC
-- place_order falla antes de crear el pedido y el botón "Confirmar pedido"
-- parece no responder.
--
-- Aplicar en Supabase (SQL Editor o psql) después de las migraciones previas:
--   psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
--     -f supabase/migrations/20261211000100_payment_methods.sql
-- ============================================================================

alter type public.payment_method add value if not exists 'nequi';
alter type public.payment_method add value if not exists 'daviplata';
alter type public.payment_method add value if not exists 'bancolombia';
alter type public.payment_method add value if not exists 'llaves';

-- Verificación: debe listar cash, card, nequi, daviplata, bancolombia, llaves.
-- select enumlabel
-- from pg_enum
-- join pg_type on pg_type.oid = pg_enum.enumtypid
-- where pg_type.typname = 'payment_method'
-- order by enumsortorder;
