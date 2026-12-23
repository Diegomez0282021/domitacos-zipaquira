import type { OrderStatus, Role, ServiceType } from "../types";

/**
 * Máquina de estados de pedidos del lado del cliente.
 *
 * Refleja exactamente `public.order_status_transition_allowed` en Postgres
 * (`supabase/migrations/20261223000800_waiter_direct_serve.sql`). Se usa en
 * el modo local/demo para rechazar transiciones inválidas sin corromper el
 * estado, igual que la RPC `update_order_status` en Supabase.
 *
 * `delivered` es terminal y un cambio al mismo estado no es una transición
 * (la RPC lo trata aparte como no-op idempotente).
 */
export function orderStatusTransitionAllowed(
  serviceType: ServiceType,
  from: OrderStatus,
  to: OrderStatus,
  role: Role,
): boolean {
  if (from === to) return false;

  if (role === "admin" || role === "superadmin") {
    if (serviceType === "dine_in") {
      return (
        (from === "pending" && to === "ready") ||
        (from === "ready" && to === "pending") ||
        (from === "ready" && to === "delivered")
      );
    }
    if (serviceType === "delivery") {
      return (
        (from === "pending" && to === "ready") ||
        (from === "ready" && to === "pending") ||
        (from === "ready" && to === "picked_up") ||
        (from === "picked_up" && to === "on_the_way") ||
        (from === "on_the_way" && to === "delivered")
      );
    }
    return false;
  }

  if (role === "kitchen") {
    return (
      (from === "pending" && to === "ready") ||
      (from === "ready" && to === "pending")
    );
  }

  if (role === "mesero") {
    return (
      serviceType === "dine_in" &&
      ((from === "pending" && to === "delivered") ||
        (from === "ready" && to === "delivered") ||
        (from === "pending" && to === "ready") ||
        (from === "ready" && to === "pending"))
    );
  }

  if (role === "delivery") {
    return (
      serviceType === "delivery" &&
      ((from === "ready" && to === "picked_up") ||
        (from === "picked_up" && to === "on_the_way") ||
        (from === "on_the_way" && to === "delivered"))
    );
  }

  return false;
}
