import type { Order } from "../types";

/** Un pedido propio no entregado es recuperable aunque aún no tenga verificación. */
export function isRecoverablePendingOrder(
  order: Order | null | undefined,
): order is Order {
  return Boolean(order && order.id && order.status !== "delivered");
}

/**
 * Integra el pedido recuperado del servidor en la lista visible sin duplicarlo.
 * Si el pedido ya está en la lista se conserva la versión más reciente; un
 * pedido entregado nunca retrocede a un estado anterior.
 */
export function mergeRecoveredOrder(
  orders: Order[],
  recovered: Order | null | undefined,
): Order[] {
  if (!isRecoverablePendingOrder(recovered)) return orders;
  const index = orders.findIndex((order) => order.id === recovered.id);
  if (index === -1) return [recovered, ...orders];

  const existing = orders[index];
  const current =
    existing.status === "delivered"
      ? existing
      : recovered.updatedAt > existing.updatedAt
        ? recovered
        : existing;
  if (current === existing) return orders;
  const next = orders.slice();
  next[index] = current;
  return next;
}
