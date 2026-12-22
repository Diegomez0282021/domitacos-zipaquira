-- DomiTacos · El domiciliario registra el cobro al confirmar la entrega

-- updateOrderStatus registra paid_at cuando el pedido se marca como entregado.
-- La política orders_update continúa limitando la operación a personal autenticado.
grant update (status, courier, paid_at)
  on table public.orders
  to authenticated;
