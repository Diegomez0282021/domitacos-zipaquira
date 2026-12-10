-- DomiTacos · Permitir cambios del roster y sincronizarlos en vivo
--
-- Aplicar después de 20261205000100_ordering_and_reviews.sql.
-- Los permisos SQL permiten la operación; la política staff_write sigue
-- limitando las escrituras a admin/superadmin.

grant insert, update on public.staff to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.staff;
exception
  when duplicate_object then null;
end;
$$;
