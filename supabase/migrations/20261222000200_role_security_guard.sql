-- DomiTacos · Seguridad de roles
--
-- Un administrador autenticado puede gestionar roles operativos del equipo,
-- pero no puede:
--   · asignarse o asignar el rol superadmin;
--   · modificar una cuenta superadministradora (rol o datos);
--   · cambiar su propio rol/permisos.
-- Solo un superadmin puede administrar cuentas superadministradoras.
-- El SQL Editor (sin auth.uid()) conserva el arranque inicial de roles.

create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.role is distinct from old.role then
    -- Preserve the privileged SQL Editor bootstrap path (no JWT) while
    -- preventing authenticated non-admins from changing roles.
    if auth.uid() is not null and not public.is_admin() then
      raise exception 'Solo un administrador puede cambiar roles'
        using errcode = '42501';
    end if;

    -- Protect the last administrator across every role-change path, not only
    -- the remove_staff_member RPC. The shared transaction lock serializes
    -- concurrent direct profile updates and roster removals.
    if old.role in ('admin', 'superadmin')
       and new.role not in ('admin', 'superadmin') then
      perform pg_advisory_xact_lock(74018, 1);
      if not exists (
        select 1
          from public.profiles p
         where p.id <> old.id
           and p.role in ('admin', 'superadmin')
      ) then
        raise exception 'No se puede retirar al último administrador'
          using errcode = '23514';
      end if;
    end if;
  end if;

  if auth.uid() is not null
     and public.is_admin()
     and public.my_role() <> 'superadmin' then
    -- An admin cannot touch a superadmin account at all.
    if old.role = 'superadmin' then
      raise exception 'Solo un superadministrador puede modificar una cuenta superadministradora'
        using errcode = '42501';
    end if;

    if new.role is distinct from old.role then
      -- An admin cannot promote anyone (including themselves) to superadmin.
      if new.role = 'superadmin' then
        raise exception 'Solo un superadministrador puede asignar el rol superadministrador'
          using errcode = '42501';
      end if;

      -- An admin cannot modify their own role/permissions.
      if old.id = auth.uid() then
        raise exception 'Un administrador no puede modificar sus propios permisos'
          using errcode = '42501';
      end if;
    end if;
  end if;

  return new;
end;
$$;
