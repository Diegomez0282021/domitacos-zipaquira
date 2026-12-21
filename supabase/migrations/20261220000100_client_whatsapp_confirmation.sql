-- ============================================================================
-- DomiTacos · Confirmación automática del cliente por WhatsApp
--
-- Aplicar después de 20261218000200_whatsapp_phone_required.sql.
--
-- El cliente confirma haber enviado el mensaje de WhatsApp desde su compra.
-- La función valida que el pedido pertenezca a la sesión actual y registra
-- la confirmación para que el seguimiento quede disponible de inmediato.
-- El flujo manual del personal (confirm_order_whatsapp) no cambia.
-- ============================================================================

comment on column public.orders.whatsapp_confirmed_by is
  'auth.uid() del miembro del equipo que verificó el mensaje o del cliente que confirmó haberlo enviado; se conserva como identidad de auditoría.';

create or replace function public.confirm_order_whatsapp_customer(p_order_id uuid)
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
  v_customer_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Se requiere una sesión para validar el pedido'
      using errcode = '28000';
  end if;

  select o.whatsapp_confirmed_at, o.whatsapp_confirmed_by, o.customer_id
    into v_confirmed_at, v_confirmed_by, v_customer_id
    from public.orders o
   where o.id = p_order_id
   for update;

  if not found then
    raise exception 'No se encontró el pedido'
      using errcode = 'P0002';
  end if;

  if v_customer_id is null or v_customer_id <> auth.uid() then
    raise exception 'No tienes permiso para validar este pedido por WhatsApp'
      using errcode = '42501';
  end if;

  -- Preserva la primera verificación si el personal ya la había registrado.
  if v_confirmed_by is null then
    update public.orders o
       set whatsapp_confirmed_at = coalesce(o.whatsapp_confirmed_at, now()),
           whatsapp_confirmed_by = auth.uid()
     where o.id = p_order_id
     returning o.whatsapp_confirmed_at, o.whatsapp_confirmed_by
          into v_confirmed_at, v_confirmed_by;
  end if;

  return query select v_confirmed_at, v_confirmed_by;
end;
$$;

revoke all on function public.confirm_order_whatsapp_customer(uuid)
  from public, anon, authenticated;
grant execute on function public.confirm_order_whatsapp_customer(uuid)
  to authenticated;
