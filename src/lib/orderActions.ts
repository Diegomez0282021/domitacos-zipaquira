import type { CartLine, Order, OrderItem, OrderStatus, Product } from "../types";
import { isWhatsappConfirmationVerified } from "./whatsappConfirmation";

type OrderNotification = Pick<
  Order,
  | "id"
  | "code"
  | "customerName"
  | "createdAt"
  | "status"
  | "serviceType"
  | "tableNumber"
>;

export function orderItemCount(
  order: Pick<Order, "items"> | null | undefined,
): number {
  if (!order) return 0;
  return order.items.reduce((sum, item) => sum + item.quantity, 0);
}

export function buildCartForRepeatOrder(
  items: readonly Pick<OrderItem, "productId" | "quantity" | "notes">[],
  products: readonly Pick<Product, "id" | "available">[],
): CartLine[] {
  const availableIds = new Set(
    products.filter((product) => product.available).map((product) => product.id),
  );

  const lines = new Map<string, CartLine>();
  for (const item of items) {
    if (
      !availableIds.has(item.productId) ||
      !Number.isFinite(item.quantity) ||
      item.quantity <= 0
    ) {
      continue;
    }

    const key = `${item.productId}\u0000${item.notes}`;
    const existing = lines.get(key);
    if (existing) {
      existing.quantity += item.quantity;
    } else {
      lines.set(key, {
        productId: item.productId,
        quantity: item.quantity,
        notes: item.notes,
      });
    }
  }
  return [...lines.values()];
}

export function hasUnavailableRepeatOrderItems(
  items: readonly Pick<OrderItem, "productId">[],
  products: readonly Pick<Product, "id" | "available">[],
): boolean {
  const availableIds = new Set(
    products.filter((product) => product.available).map((product) => product.id),
  );
  return items.some((item) => !availableIds.has(item.productId));
}

export function deliveryStatusAfterRouteAction(
  isStartingRoute: boolean,
): OrderStatus | null {
  return isStartingRoute ? "on_the_way" : null;
}

/**
 * Un pedido hecho por un cliente (no por el personal) no debe prepararse en
 * cocina hasta que el equipo confirme el mensaje de WhatsApp. Las comandas de
 * mesa creadas por el mesero no requieren esta validación.
 */
export function needsWhatsappConfirmationBeforeKitchen(
  order: Pick<
    Order,
    "customerId" | "whatsappConfirmedAt" | "whatsappConfirmedBy"
  >,
): boolean {
  if (!order.customerId) return false;
  return !isWhatsappConfirmationVerified({
    confirmedAt: order.whatsappConfirmedAt,
    confirmedBy: order.whatsappConfirmedBy,
  });
}

/**
 * Entregas completadas por un domiciliario concreto. El panel del domiciliario
 * es personal: no debe sumar propinas ni entregas de otros repartidores.
 */
export function isOrderDeliveredBy(
  order: Pick<Order, "serviceType" | "status" | "courier">,
  courierName: string,
): boolean {
  const courier = (order.courier ?? "").trim();
  const target = courierName.trim();
  return (
    order.serviceType === "delivery" &&
    order.status === "delivered" &&
    courier.length > 0 &&
    courier === target
  );
}

export function getAdminOrderNotificationSummary(
  orders: readonly OrderNotification[],
): {
  activeCount: number;
  pendingCount: number;
  readyCount: number;
  recent: OrderNotification[];
} {
  const activeOrders = orders.filter((order) => order.status !== "delivered");

  return {
    activeCount: activeOrders.length,
    pendingCount: activeOrders.filter((order) => order.status === "pending")
      .length,
    readyCount: activeOrders.filter((order) => order.status === "ready").length,
    recent: [...activeOrders]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 5),
  };
}

export function getAdminUnreadOrderCount(
  orders: readonly Pick<Order, "id" | "status">[],
  readOrderIds: ReadonlySet<string>,
): number {
  return orders.filter(
    (order) => order.status !== "delivered" && !readOrderIds.has(order.id),
  ).length;
}
