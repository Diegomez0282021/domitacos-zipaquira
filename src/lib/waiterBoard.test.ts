import { describe, expect, it } from "vitest";
import type { Order } from "../types";
import { buildWaiterBoard } from "./waiterBoard";

function order(overrides: Partial<Order>): Order {
  return {
    id: "order-1",
    code: "DT-2001",
    createdAt: 1_000,
    updatedAt: 2_000,
    status: "pending",
    serviceType: "dine_in",
    tableNumber: 1,
    tableZone: "Salón",
    customerName: "Mesa 1",
    phone: "",
    address: "",
    addressNotes: "",
    paymentMethod: "cash",
    items: [],
    subtotal: 0,
    deliveryFee: 0,
    total: 0,
    etaMinutes: 20,
    ...overrides,
  };
}

describe("buildWaiterBoard", () => {
  it("only includes dine-in comandas and keeps ready ones first in active", () => {
    const board = buildWaiterBoard([
      order({ id: "pending-1", status: "pending", createdAt: 100 }),
      order({ id: "preparing-1", status: "preparing", createdAt: 50 }),
      order({ id: "ready-1", status: "ready", updatedAt: 300 }),
      order({ id: "delivered-1", status: "delivered", updatedAt: 400 }),
      order({
        id: "delivery-1",
        serviceType: "delivery",
        status: "pending",
        tableNumber: undefined,
      }),
    ]);

    expect(board.active.map((item) => item.id)).toEqual([
      "ready-1",
      "preparing-1",
      "pending-1",
    ]);
    expect(board.pending.map((item) => item.id)).toEqual([
      "preparing-1",
      "pending-1",
    ]);
    expect(board.ready.map((item) => item.id)).toEqual(["ready-1"]);
    expect(board.history.map((item) => item.id)).toEqual(["delivered-1"]);
  });

  it("hides comandas whose table was already released and sorts history newest first", () => {
    const board = buildWaiterBoard([
      order({
        id: "released",
        status: "pending",
        tableReleasedAt: 500,
      }),
      order({ id: "old-delivered", status: "delivered", updatedAt: 100 }),
      order({ id: "new-delivered", status: "delivered", updatedAt: 900 }),
    ]);

    expect(board.active).toEqual([]);
    expect(board.pending).toEqual([]);
    expect(board.history.map((item) => item.id)).toEqual([
      "new-delivered",
      "old-delivered",
    ]);
  });

  it("keeps the most recent history entries up to the configured limit", () => {
    const orders = Array.from({ length: 5 }, (_, index) =>
      order({
        id: `delivered-${index}`,
        status: "delivered",
        updatedAt: index * 100,
      }),
    );
    const board = buildWaiterBoard(orders, 2);
    expect(board.history.map((item) => item.id)).toEqual([
      "delivered-4",
      "delivered-3",
    ]);
  });
});
