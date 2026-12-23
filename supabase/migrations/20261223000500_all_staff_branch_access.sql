-- ============================================================================
-- DomiTacos · Acceso de todo el personal a todas las sucursales activas
--
-- Todos los roles (cliente, admin, superadmin, cocina, mesero y domiciliario)
-- pueden elegir y cambiar la sucursal activa desde la interfaz. Las políticas
-- RLS y las RPC siguen aislando los datos por sucursal, pero la autorización
-- ya no depende de que el perfil esté asignado a esa sucursal: cualquier
-- integrante del equipo puede operar en una sucursal activa.
--
-- La sucursal asignada en `profiles.branch_id` / `staff.branch_id` sigue siendo
-- la sede por defecto al iniciar sesión y la sede de recogida del domiciliario.
-- ============================================================================

create or replace function public.can_access_branch(p_branch_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_staff()
    and exists (
      select 1
        from public.branches b
       where b.id = p_branch_id
         and b.is_active
    );
$$;

revoke all on function public.can_access_branch(text)
  from public, anon, authenticated;
grant execute on function public.can_access_branch(text) to anon, authenticated;
