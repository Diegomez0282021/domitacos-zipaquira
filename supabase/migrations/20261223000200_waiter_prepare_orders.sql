-- DomiTacos · El mesero también puede preparar pedidos
--
-- Además de servir mesas (ready → delivered), el mesero puede mover un pedido
-- entre pendiente y listo, igual que cocina. La máquina de estados sigue siendo
-- la única vía de escritura sobre orders.

create or replace function public.order_status_transition_allowed(
  p_service_type public.service_type,
  p_from public.order_status,
  p_to public.order_status,
  p_role public.app_role
)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select case
    when p_from = p_to then false
    when p_role in ('admin', 'superadmin') then
      case p_service_type
        when 'dine_in' then
          (p_from = 'pending' and p_to = 'ready')
          or (p_from = 'ready' and p_to = 'pending')
          or (p_from = 'ready' and p_to = 'delivered')
        when 'delivery' then
          (p_from = 'pending' and p_to = 'ready')
          or (p_from = 'ready' and p_to = 'pending')
          or (p_from = 'ready' and p_to = 'picked_up')
          or (p_from = 'picked_up' and p_to = 'on_the_way')
          or (p_from = 'on_the_way' and p_to = 'delivered')
        else false
      end
    when p_role = 'kitchen' then
      (p_from = 'pending' and p_to = 'ready')
      or (p_from = 'ready' and p_to = 'pending')
    when p_role = 'mesero' then
      (
        (p_from = 'pending' and p_to = 'ready')
        or (p_from = 'ready' and p_to = 'pending')
      )
      or (
        p_service_type = 'dine_in'
        and p_from = 'ready'
        and p_to = 'delivered'
      )
    when p_role = 'delivery' then
      p_service_type = 'delivery'
      and (
        (p_from = 'ready' and p_to = 'picked_up')
        or (p_from = 'picked_up' and p_to = 'on_the_way')
        or (p_from = 'on_the_way' and p_to = 'delivered')
      )
    else false
  end;
$$;

revoke all on function public.order_status_transition_allowed(
  public.service_type, public.order_status, public.order_status, public.app_role
) from public, anon, authenticated;
