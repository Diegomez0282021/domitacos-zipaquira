-- Team administration: automatic mesero check-in and safe staff removal.

create or replace function public.start_mesero_shift()
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff_id uuid;
begin
  if auth.uid() is null or public.my_role() <> 'mesero' then
    raise exception 'Solo un mesero autenticado puede iniciar su turno'
      using errcode = '42501';
  end if;

  select s.id
    into v_staff_id
    from public.staff s
   where s.profile_id = auth.uid()
     and s.role = 'Mesero'
   for update;

  if not found then
    -- Never infer account ownership from an editable display name.
    return false;
  end if;

  update public.staff s
     set status = 'active'
   where s.id = v_staff_id
     and s.profile_id = auth.uid()
     and s.role = 'Mesero';

  return found;
end;
$$;

revoke all on function public.start_mesero_shift()
  from public, anon, authenticated;
grant execute on function public.start_mesero_shift()
  to authenticated;

create or replace function public.remove_staff_member(p_staff_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_profile_id uuid;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Solo un administrador puede retirar integrantes del equipo'
      using errcode = '42501';
  end if;

  select s.profile_id
    into v_profile_id
    from public.staff s
   where s.id = p_staff_id
   for update of s;

  if not found then
    return false;
  end if;

  -- Keep the Auth account and order history, but immediately revoke its staff
  -- RLS permissions by demoting the linked profile. The profile trigger
  -- serializes and rejects removal of the last admin.
  if v_profile_id is not null then
    update public.profiles
       set role = 'client'
     where id = v_profile_id
       and role <> 'client';
  end if;

  delete from public.staff where id = p_staff_id;
  return true;
end;
$$;

revoke all on function public.remove_staff_member(uuid)
  from public, anon, authenticated;
grant execute on function public.remove_staff_member(uuid)
  to authenticated;

-- Protect the last administrator across every role-change path, not only the
-- remove_staff_member RPC. The shared transaction lock serializes concurrent
-- direct profile updates and roster removals.
create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role then
    -- Preserve the privileged SQL Editor bootstrap path (no JWT) while
    -- preventing authenticated non-admins from changing roles.
    if auth.uid() is not null and not public.is_admin() then
      raise exception 'Solo un administrador puede cambiar roles'
        using errcode = '42501';
    end if;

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

  return new;
end;
$$;
