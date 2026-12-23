-- ============================================================================
-- DomiTacos · Sucursal fija para taquero/cocina y mesero
--
-- Los roles operativos (kitchen y mesero) trabajan únicamente en la sucursal
-- que les asignó el administrador en `profiles.branch_id` / `staff.branch_id`.
-- Admin, superadmin y domiciliario conservan acceso a todas las sucursales
-- activas para supervisar y medir estadísticas por sede.
--
-- Esta función alimenta las políticas RLS y las RPC de pedidos, mesas y
-- personal, por lo que la restricción se cumple también del lado del servidor.
-- ============================================================================

-- Asegura que todo perfil operativo tenga la sucursal de su ficha de personal.
update public.profiles p
   set branch_id = s.branch_id
  from public.staff s
 where s.profile_id = p.id
   and p.role in ('kitchen', 'mesero')
   and p.branch_id is null;

create or replace function public.can_access_branch(p_branch_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.branches b
     where b.id = p_branch_id
       and b.is_active
       and public.is_staff()
       and (
         public.is_admin()
         or exists (
           select 1
             from public.profiles p
            where p.id = auth.uid()
              and p.role = 'delivery'
         )
         or exists (
           select 1
             from public.profiles p
            where p.id = auth.uid()
              and p.role in ('kitchen', 'mesero')
              and (
                p.branch_id = p_branch_id
                or (
                  p.branch_id is null
                  and exists (
                    select 1
                      from public.staff s
                     where s.profile_id = p.id
                       and s.branch_id = p_branch_id
                  )
                )
              )
         )
       )
  );
$$;

revoke all on function public.can_access_branch(text)
  from public, anon, authenticated;
grant execute on function public.can_access_branch(text) to anon, authenticated;
