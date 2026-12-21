-- DomiTacos · La confirmación de WhatsApp requiere validación del personal
--
-- El cliente puede informar que envió el mensaje, pero no puede marcar el
-- pedido como verificado. Solo el personal autorizado debe escribir la
-- metadata de confirmación.

drop function if exists public.confirm_order_whatsapp_customer(uuid);

comment on column public.orders.whatsapp_confirmed_by is
  'auth.uid() del miembro del equipo que verificó manualmente el mensaje de WhatsApp.';
