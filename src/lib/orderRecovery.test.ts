import { describe, expect, it } from "vitest";
import { createInitialState } from "../data";
import type { Order } from "../types";
import {
  isRecoverablePendingOrder,
  mergeRecoveredOrder,
} from "./orderRecovery";

const demoOrder = createInitialState().orders.find(
  (order) => order.serviceType === "delivery",
) as Order;

describe("orderRecovery", () => {
  it("treats own non-delivered orders as recoverable", () => {
    expect(isRecoverablePendingOrder(demoOrder)).toBe(true);
    expect(
      isRecoverablePendingOrder({ ...demoOrder, status: "on_the_way" }),
    ).toBe(true);
    expect(
      isRecoverablePendingOrder({ ...demoOrder, status: "delivered" }),
    ).toBe(false);
    expect(isRecoverablePendingOrder(null)).toBe(false);
    expect(isRecoverablePendingOrder(undefined)).toBe(false);
  });

  it("adds a recovered order hidden by the WhatsApp read gate without duplicating it", () => {
    const pending = { ...demoOrder, status: "pending" as const };
    const merged = mergeRecoveredOrder([], pending);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe(pending.id);

    const again = mergeRecoveredOrder(merged, pending);
    expect(again).toHaveLength(1);
  });

  it("keeps the freshest version of a recovered order and never reverts a delivered one", () => {
    const base = { ...demoOrder, status: "ready" as const, updatedAt: 100 };
    const fresher = { ...base, status: "picked_up" as const, updatedAt: 200 };
    const merged = mergeRecoveredOrder([base], fresher);
    expect(merged[0].status).toBe("picked_up");

    const delivered = {
      ...base,
      status: "delivered" as const,
      updatedAt: 300,
    };
    const afterDelivered = mergeRecoveredOrder([delivered], fresher);
    expect(afterDelivered[0].status).toBe("delivered");
  });

  it("ignores a stale recovered snapshot whose order is already delivered", () => {
    expect(
      mergeRecoveredOrder([demoOrder], {
        ...demoOrder,
        status: "delivered",
      }),
    ).toEqual([demoOrder]);
  });
});
