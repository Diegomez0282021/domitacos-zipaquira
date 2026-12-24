import { describe, expect, it } from "vitest";
import type { Order, OrderItem, Product } from "../types";
import {
  buildCartForRepeatOrder,
  deliveryStatusAfterRouteAction,
  getAdminUnreadOrderCount,
  hasUnavailableRepeatOrderItems,
  getAdminOrderNotificationSummary,
  isOrderDeliveredBy,
  needsWhatsappConfirmationBeforeKitchen,
  orderItemCount,
} from "./orderActions";

describe("buildCartForRepeatOrder", () => {
  it("creates a fresh cart with only available items from the previous order", () => {
    const items: Pick<OrderItem, "productId" | "quantity" | "notes">[] = [
      { productId: "pastor", quantity: 2, notes: "sin cebolla" },
      { productId: "horchata", quantity: 1, notes: "" },
      { productId: "unavailable", quantity: 1, notes: "" },
    ];
    const products: Pick<Product, "id" | "available">[] = [
      { id: "pastor", available: true },
      { id: "horchata", available: true },
      { id: "unavailable", available: false },
    ];

    expect(buildCartForRepeatOrder(items, products)).toEqual([
      { productId: "pastor", quantity: 2, notes: "sin cebolla" },
      { productId: "horchata", quantity: 1, notes: "" },
    ]);
  });

  it("returns an empty cart when none of the previous products are available", () => {
    expect(
      buildCartForRepeatOrder(
        [{ productId: "pastor", quantity: 1, notes: "" }],
        [{ id: "pastor", available: false }],
      ),
    ).toEqual([]);
  });

  it("merges identical product and note lines to keep cart entries unique", () => {
    expect(
      buildCartForRepeatOrder(
        [
          { productId: "pastor", quantity: 1, notes: "sin cebolla" },
          { productId: "pastor", quantity: 2, notes: "sin cebolla" },
        ],
        [{ id: "pastor", available: true }],
      ),
    ).toEqual([
      { productId: "pastor", quantity: 3, notes: "sin cebolla" },
    ]);
  });

  it("does not report merged duplicate lines as unavailable", () => {
    expect(
      hasUnavailableRepeatOrderItems(
        [{ productId: "pastor" }, { productId: "pastor" }],
        [{ id: "pastor", available: true }],
      ),
    ).toBe(false);
  });

  it("reports when any original order item is no longer available", () => {
    expect(
      hasUnavailableRepeatOrderItems(
        [{ productId: "pastor" }, { productId: "agua" }],
        [{ id: "pastor", available: true }],
      ),
    ).toBe(true);
  });
});

describe("orderItemCount", () => {
  it("sums item quantities and treats missing orders as empty", () => {
    const order = {
      items: [
        { productId: "pastor", quantity: 2, notes: "" },
        { productId: "horchata", quantity: 1, notes: "" },
      ],
    } as Pick<Order, "items">;

    expect(orderItemCount(order)).toBe(3);
    expect(orderItemCount(null)).toBe(0);
    expect(orderItemCount({ items: [] })).toBe(0);
  });
});

describe("deliveryStatusAfterRouteAction", () => {
  it("moves an order en route whether or not a navigation app is opened", () => {
    expect(deliveryStatusAfterRouteAction(true)).toBe("on_the_way");
  });

  it("does not change status when the address modal is only for viewing", () => {
    expect(deliveryStatusAfterRouteAction(false)).toBeNull();
  });
});

describe("isOrderDeliveredBy", () => {
  const delivered = {
    serviceType: "delivery" as const,
    status: "delivered" as const,
  };

  it("matches only delivered delivery orders from that courier", () => {
    expect(isOrderDeliveredBy({ ...delivered, courier: "Diego" }, " Diego ")).toBe(true);
    expect(isOrderDeliveredBy({ ...delivered, courier: "Otro" }, "Diego")).toBe(false);
    expect(isOrderDeliveredBy({ ...delivered, courier: undefined }, "Diego")).toBe(false);
    expect(
      isOrderDeliveredBy(
        { serviceType: "dine_in", status: "delivered", courier: "Diego" },
        "Diego",
      ),
    ).toBe(false);
    expect(
      isOrderDeliveredBy(
        { ...delivered, status: "on_the_way", courier: "Diego" },
        "Diego",
      ),
    ).toBe(false);
  });
});

describe("needsWhatsappConfirmationBeforeKitchen", () => {
  const confirmed = {
    whatsappConfirmedAt: Date.parse("2026-12-22T10:00:00.000Z"),
    whatsappConfirmedBy: "staff-profile-id",
  };

  it("blocks customer orders until WhatsApp is verified", () => {
    expect(
      needsWhatsappConfirmationBeforeKitchen({ customerId: "client-id" }),
    ).toBe(true);
    expect(
      needsWhatsappConfirmationBeforeKitchen({
        customerId: "client-id",
        whatsappConfirmedAt: confirmed.whatsappConfirmedAt,
      }),
    ).toBe(true);
    expect(
      needsWhatsappConfirmationBeforeKitchen({
        customerId: "client-id",
        ...confirmed,
      }),
    ).toBe(false);
  });

  it("lets staff-created table orders into the kitchen directly", () => {
    expect(needsWhatsappConfirmationBeforeKitchen({})).toBe(false);
  });
});

describe("getAdminOrderNotificationSummary", () => {
  const order = (
    id: string,
    status: Order["status"],
    createdAt: number,
  ): Pick<Order, "id" | "code" | "customerName" | "createdAt" | "status" | "serviceType"> => ({
    id,
    code: id.toUpperCase(),
    customerName: `Cliente ${id}`,
    createdAt,
    status,
    serviceType: "delivery",
  });

  it("summarizes live orders and sorts the recent feed newest first", () => {
    const summary = getAdminOrderNotificationSummary([
      order("old", "pending", 1),
      order("ready", "ready", 3),
      order("new", "pending", 5),
      order("done", "delivered", 7),
    ]);

    expect(summary.activeCount).toBe(3);
    expect(summary.pendingCount).toBe(2);
    expect(summary.readyCount).toBe(1);
    expect(summary.recent.map((item) => item.id)).toEqual([
      "new",
      "ready",
      "old",
    ]);
  });
});

describe("getAdminUnreadOrderCount", () => {
  it("decreases as active order notifications are reviewed", () => {
    const orders = [
      { id: "pending", status: "pending" },
      { id: "ready", status: "ready" },
      { id: "done", status: "delivered" },
    ] as const;

    expect(getAdminUnreadOrderCount(orders, new Set())).toBe(2);
    expect(getAdminUnreadOrderCount(orders, new Set(["pending"]))).toBe(1);
    expect(getAdminUnreadOrderCount(orders, new Set(["pending", "ready"]))).toBe(0);
  });
});
