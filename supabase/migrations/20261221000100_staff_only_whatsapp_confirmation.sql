-- DomiTacos · La confirmación de WhatsApp requiere validación del personal
--
-- El cliente puede informar que envió el mensaje, pero no puede marcar el
-- pedido como verificado. Solo el personal autorizado debe escribir la
-- metadata de confirmación.

-- Las confirmaciones creadas por clientes durante el flujo anterior dejan de
-- ser válidas; solo se conservan las registradas por personal autorizado.
update public.orders
   set whatsapp_confirmed_at = null,
       whatsapp_confirmed_by = null
 where whatsapp_confirmed_by in (
   select id from public.profiles where role = 'client'
 );

drop function if exists public.confirm_order_whatsapp_customer(uuid);

comment on column public.orders.whatsapp_confirmed_by is
  'auth.uid() del miembro del equipo que verificó manualmente el mensaje de WhatsApp.';
