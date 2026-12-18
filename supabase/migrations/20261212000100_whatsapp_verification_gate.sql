-- WhatsApp is only verified after an authorized team member checks the
-- received message. A customer opening wa.me is not evidence of confirmation.

alter table public.orders
  add column if not exists whatsapp_confirmed_by uuid;

comment on column public.orders.whatsapp_confirmed_by is
  'auth.uid() of the team member who manually verified the WhatsApp message; retained as audit identity if the account is later removed.';

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'orders_whatsapp_confirmation_actor_check'
       and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_whatsapp_confirmation_actor_check
      check (
        whatsapp_confirmed_by is null
        or whatsapp_confirmed_at is not null
      );
  end if;
end;
$$;

-- A timestamp left by an older client is not a verified confirmation unless
-- it has an authenticated staff actor. Do not backfill legacy timestamps.
drop policy if exists orders_select on public.orders;
create policy orders_select on public.orders
  for select to authenticated
  using (
    public.is_staff()
    or (
      customer_id = auth.uid()
      and whatsapp_confirmed_at is not null
      and whatsapp_confirmed_by is not null
    )
  );

drop policy if exists order_items_select on public.order_items;
create policy order_items_select on public.order_items
  for select to authenticated
  using (
    exists (
      select 1
        from public.orders o
       where o.id = order_items.order_id
         and (
           public.is_staff()
           or (
             o.customer_id = auth.uid()
             and o.whatsapp_confirmed_at is not null
             and o.whatsapp_confirmed_by is not null
           )
         )
    )
  );

drop policy if exists history_select on public.order_status_history;
create policy history_select on public.order_status_history
  for select to authenticated
  using (
    public.is_staff()
    or exists (
      select 1
        from public.orders o
       where o.id = order_status_history.order_id
         and o.customer_id = auth.uid()
         and o.whatsapp_confirmed_at is not null
         and o.whatsapp_confirmed_by is not null
    )
  );

-- Staff can still update the operational fields used by the app, but cannot
-- write WhatsApp confirmation metadata through the REST table endpoint.
revoke update on table public.orders from public, anon, authenticated;
grant update (status, courier) on table public.orders to authenticated;

-- DROP is required because the old function returned boolean. This version
-- returns the persisted server timestamp and authenticated actor.
drop function if exists public.confirm_order_whatsapp(uuid);

create function public.confirm_order_whatsapp(p_order_id uuid)
returns table (
  whatsapp_confirmed_at timestamptz,
  whatsapp_confirmed_by uuid
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_confirmed_at timestamptz;
  v_confirmed_by uuid;
begin
  if auth.uid() is null
     or public.my_role() not in ('admin', 'mesero', 'delivery') then
    raise exception 'No tienes permiso para validar pedidos por WhatsApp'
      using errcode = '42501';
  end if;

  select o.whatsapp_confirmed_at, o.whatsapp_confirmed_by
    into v_confirmed_at, v_confirmed_by
    from public.orders o
   where o.id = p_order_id
   for update;

  if not found then
    raise exception 'No se encontró el pedido'
      using errcode = 'P0002';
  end if;

  -- Preserve the first authorized verifier. Legacy timestamp-only values are
  -- replaced with the actual staff verification time.
  if v_confirmed_by is null then
    update public.orders o
       set whatsapp_confirmed_at = now(),
           whatsapp_confirmed_by = auth.uid()
     where o.id = p_order_id
     returning o.whatsapp_confirmed_at, o.whatsapp_confirmed_by
          into v_confirmed_at, v_confirmed_by;
  end if;

  return query select v_confirmed_at, v_confirmed_by;
end;
$$;

revoke all on function public.confirm_order_whatsapp(uuid)
  from public, anon, authenticated;
grant execute on function public.confirm_order_whatsapp(uuid)
  to authenticated;
