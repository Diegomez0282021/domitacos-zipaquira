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
  v_profile_role public.app_role;
  v_other_admins integer;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Solo un administrador puede retirar integrantes del equipo'
      using errcode = '42501';
  end if;

  -- Serialize roster removals so two admins cannot concurrently remove each
  -- other and both pass the last-admin check.
  perform pg_advisory_xact_lock(74018, 1);

  select s.profile_id, p.role
    into v_profile_id, v_profile_role
    from public.staff s
    left join public.profiles p on p.id = s.profile_id
   where s.id = p_staff_id
   for update of s;

  if not found then
    return false;
  end if;

  if v_profile_id is not null
     and v_profile_role in ('admin', 'superadmin') then
    select count(*)::integer
      into v_other_admins
      from public.profiles p
     where p.id <> v_profile_id
       and p.role in ('admin', 'superadmin');

    if v_other_admins = 0 then
      raise exception 'No se puede retirar al último administrador'
        using errcode = '23514';
    end if;
  end if;

  -- Keep the Auth account and order history, but immediately revoke its staff
  -- RLS permissions by demoting the linked profile.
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
