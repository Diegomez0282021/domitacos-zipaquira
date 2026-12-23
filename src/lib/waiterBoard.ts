import type { Order } from "../types";

export type WaiterKdsColumn = "active" | "history";

export interface WaiterBoardData {
  /** Todos los pedidos de mesa activos, listos primero y luego en cocina. */
  active: Order[];
  /** Comandas de mesa que cocina todavía no ha marcado como listas. */
  pending: Order[];
  /** Comandas listas para que el mesero las sirva en la mesa. */
  ready: Order[];
  /** Últimas comandas ya servidas (entregadas) en esta sucursal. */
  history: Order[];
}

export const WAITER_HISTORY_LIMIT = 50;

const isActiveComanda = (order: Order) =>
  order.serviceType === "dine_in" && !order.tableReleasedAt;

/**
 * Separa las comandas de mesa para la pantalla del mesero. Solo incluye
 * pedidos con servicio en mesa: los domicilios viven en su propia app.
 * El mesero trabaja sobre una sola lista de pedidos activos y al marcar
 * servido (`delivered`) la comanda entra al historial. Como `delivered` ya no
 * está activa, también desaparece automáticamente del tablero del taquero.
 */
export function buildWaiterBoard(
  orders: readonly Order[],
  historyLimit = WAITER_HISTORY_LIMIT,
): WaiterBoardData {
  const comandas = orders.filter((order) => order.serviceType === "dine_in");

  const pending = comandas
    .filter(
      (order) =>
        isActiveComanda(order) &&
        (order.status === "pending" || order.status === "preparing"),
    )
    .sort((a, b) => a.createdAt - b.createdAt);

  const ready = comandas
    .filter((order) => isActiveComanda(order) && order.status === "ready")
    .sort((a, b) => a.updatedAt - b.updatedAt);

  const history = comandas
    .filter((order) => order.status === "delivered")
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, Math.max(0, historyLimit));

  return {
    active: [...ready, ...pending],
    pending,
    ready,
    history,
  };
}
