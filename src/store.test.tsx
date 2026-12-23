// @vitest-environment jsdom

import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProvider, useApp } from "./store";
import type { Order, Product } from "./types";

const apiMocks = vi.hoisted(() => ({
  cancelPendingOrderRemote: vi.fn(),
  cleanupExpiredOrdersRemote: vi.fn(),
  ensureClientSession: vi.fn(),
  fetchBusinessSettings: vi.fn(),
  fetchOrders: vi.fn(),
  fetchProducts: vi.fn(),
  fetchReviews: vi.fn(),
  fetchStaff: vi.fn(),
  getCustomerSession: vi.fn(),
  getPendingOrderRemote: vi.fn(),
  getStaffSession: vi.fn(),
  placeOrderRemote: vi.fn(),
  placeTableOrderRemote: vi.fn(),
  updateOrderStatusRemote: vi.fn(),
}));

vi.mock("./db/client", () => ({
  dataMode: "supabase",
  supabase: null,
  requireSupabase: () => {
    throw new Error("Supabase no debe llamarse directamente en estas pruebas.");
  },
}));

vi.mock("./db/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./db/api")>();
  return { ...actual, ...apiMocks };
});

const product: Product = {
  id: "taco-birria",
  name: "Taco de Birria",
  description: "Taco de birria",
  price: 15000,
  category: "Tacos",
  image: "images/taco.jpg",
  spicy: 0,
  available: true,
  popular: true,
  prepTime: "10 min",
};

function makeOrder(overrides: Partial<Order> = {}): Order {
  const now = Date.parse("2026-12-22T10:00:00.000Z");
  return {
    id: "11111111-1111-4111-8111-111111111111",
    code: "DT-2001",
    createdAt: now,
    updatedAt: now,
    status: "pending",
    serviceType: "delivery",
    customerName: "Camila Restrepo",
    phone: "3124567890",
    address: "Calle 4 # 6-12, Zipaquirá",
    addressNotes: "Torre 2",
    addressLatitude: 5.026,
    addressLongitude: -74.004,
    paymentMethod: "cash",
    items: [
      {
        productId: product.id,
        name: product.name,
        price: product.price,
        quantity: 2,
        notes: "",
        image: product.image,
      },
    ],
    subtotal: 30000,
    deliveryFee: 6000,
    total: 36000,
    tip: 0,
    etaMinutes: 38,
    version: 1,
    ...overrides,
  };
}

const customer = {
  name: "Camila Restrepo",
  phone: "3124567890",
  serviceType: "delivery" as const,
  address: "Calle 4 # 6-12, Zipaquirá",
  addressNotes: "Torre 2",
  addressLatitude: 5.026,
  addressLongitude: -74.004,
};

let latest: ReturnType<typeof useApp> | null = null;

function Probe() {
  latest = useApp();
  return null;
}

function renderApp() {
  return render(
    <AppProvider>
      <Probe />
    </AppProvider>,
  );
}

function currentApp(): ReturnType<typeof useApp> {
  if (!latest) throw new Error("La app de prueba aún no está montada.");
  return latest;
}

async function waitForReady() {
  await waitFor(() => expect(currentApp().ready).toBe(true));
}

describe("order recovery and idempotency store", () => {
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    window.localStorage.clear();
    latest = null;
    for (const mock of Object.values(apiMocks)) mock.mockReset();
    apiMocks.fetchBusinessSettings.mockResolvedValue(null);
    apiMocks.fetchOrders.mockResolvedValue([]);
    apiMocks.fetchProducts.mockResolvedValue([]);
    apiMocks.fetchReviews.mockResolvedValue([]);
    apiMocks.fetchStaff.mockResolvedValue([]);
    apiMocks.getCustomerSession.mockResolvedValue(null);
    apiMocks.getPendingOrderRemote.mockResolvedValue(null);
    apiMocks.getStaffSession.mockResolvedValue(null);
    apiMocks.ensureClientSession.mockResolvedValue(undefined);
    consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    consoleError.mockRestore();
  });

  it("recovers the pending order after a reload without recreating it", async () => {
    const pending = makeOrder();
    apiMocks.getPendingOrderRemote.mockResolvedValue(pending);
    apiMocks.fetchOrders.mockResolvedValue([]); // la RLS aún lo oculta

    const first = renderApp();
    await waitForReady();
    await waitFor(() => expect(currentApp().pendingOrder?.id).toBe(pending.id));

    expect(currentApp().state.orders.filter((o) => o.id === pending.id)).toHaveLength(1);
    expect(currentApp().activeOrder).toBeUndefined();
    expect(apiMocks.placeOrderRemote).not.toHaveBeenCalled();

    first.unmount();
    window.localStorage.clear();
    latest = null;

    renderApp();
    await waitForReady();
    await waitFor(() => expect(currentApp().pendingOrder?.id).toBe(pending.id));

    expect(apiMocks.getPendingOrderRemote).toHaveBeenCalledTimes(2);
    expect(apiMocks.placeOrderRemote).not.toHaveBeenCalled();
    expect(currentApp().state.orders.filter((o) => o.id === pending.id)).toHaveLength(1);
  });

  it("reuses the checkout key on retry and exposes the new order as pending without bypassing the WhatsApp gate", async () => {
    const created = makeOrder();
    apiMocks.fetchProducts.mockResolvedValue([product]);
    apiMocks.placeOrderRemote
      .mockRejectedValueOnce(new Error("Failed to fetch"))
      .mockResolvedValueOnce(created);

    renderApp();
    await waitForReady();

    act(() => {
      currentApp().addToCart(product.id, 2);
    });
    await waitFor(() => expect(currentApp().state.cart).toHaveLength(1));

    await act(async () => {
      await expect(
        currentApp().placeOrder(customer, "cash", 0, "checkout-key-0001"),
      ).rejects.toThrow("Failed to fetch");
    });
    expect(currentApp().state.cart).toHaveLength(1);
    expect(currentApp().pendingOrder).toBeUndefined();

    const placed = await act(async () =>
      currentApp().placeOrder(customer, "cash", 0, "checkout-key-0001"),
    );

    expect(placed?.id).toBe(created.id);
    expect(apiMocks.placeOrderRemote).toHaveBeenCalledTimes(2);
    expect(apiMocks.placeOrderRemote.mock.calls[0][0].idempotencyKey).toBe(
      "checkout-key-0001",
    );
    expect(apiMocks.placeOrderRemote.mock.calls[1][0].idempotencyKey).toBe(
      "checkout-key-0001",
    );
    expect(currentApp().state.cart).toHaveLength(0);
    expect(currentApp().state.orders.filter((o) => o.id === created.id)).toHaveLength(1);
    expect(currentApp().pendingOrder?.id).toBe(created.id);
    // El seguimiento sigue bloqueado hasta que el equipo verifique WhatsApp.
    expect(currentApp().activeOrder).toBeUndefined();
  });

  it("clears recovery once the order is delivered and keeps live updates while pending", async () => {
    const pending = makeOrder();
    apiMocks.getPendingOrderRemote.mockResolvedValue(pending);
    apiMocks.fetchOrders.mockResolvedValue([]);

    renderApp();
    await waitForReady();
    await waitFor(() => expect(currentApp().pendingOrder?.id).toBe(pending.id));

    const verified = {
      ...pending,
      whatsappConfirmedAt: Date.parse("2026-12-22T10:05:00.000Z"),
      whatsappConfirmedBy: "staff-id",
      updatedAt: Date.parse("2026-12-22T10:05:00.000Z"),
    };
    apiMocks.fetchOrders.mockResolvedValue([verified]);
    apiMocks.getPendingOrderRemote.mockResolvedValue(verified);
    await act(async () => {
      await currentApp().refreshData();
    });
    expect(currentApp().pendingOrder?.whatsappConfirmedBy).toBe("staff-id");
    expect(currentApp().state.orders.find((o) => o.id === pending.id)?.whatsappConfirmedBy).toBe(
      "staff-id",
    );

    const delivered = {
      ...verified,
      status: "delivered" as const,
      updatedAt: Date.parse("2026-12-22T10:40:00.000Z"),
    };
    apiMocks.fetchOrders.mockResolvedValue([delivered]);
    apiMocks.getPendingOrderRemote.mockResolvedValue(null);
    await act(async () => {
      await currentApp().refreshData();
    });
    expect(currentApp().pendingOrder).toBeUndefined();
    expect(currentApp().state.orders.find((o) => o.id === pending.id)?.status).toBe(
      "delivered",
    );
  });

  it("sends the expected version to update_order_status and applies the RPC result", async () => {
    const order = makeOrder({ version: 2, status: "pending" });
    apiMocks.fetchOrders.mockResolvedValue([order]);
    const updatedAt = Date.parse("2026-12-22T10:10:00.000Z");
    apiMocks.updateOrderStatusRemote.mockResolvedValue({
      id: order.id,
      status: "ready",
      version: 3,
      updatedAt,
      applied: true,
    });

    renderApp();
    await waitForReady();
    await waitFor(() => expect(currentApp().state.orders).toHaveLength(1));

    await act(async () => {
      await currentApp().updateOrderStatus(order.id, "ready");
    });

    expect(apiMocks.updateOrderStatusRemote).toHaveBeenCalledWith(
      order.id,
      "ready",
      undefined,
      undefined,
      2,
    );
    const current = currentApp().state.orders.find((o) => o.id === order.id);
    expect(current?.status).toBe("ready");
    expect(current?.version).toBe(3);
    expect(current?.updatedAt).toBe(updatedAt);
  });

  it("reconciles with the server when a concurrent status update is rejected", async () => {
    const order = makeOrder({ version: 2, status: "pending" });
    apiMocks.fetchOrders.mockResolvedValueOnce([order]);
    apiMocks.updateOrderStatusRemote.mockRejectedValue(
      new Error(
        "El pedido fue modificado por otra persona. Actualiza la lista e inténtalo de nuevo.",
      ),
    );

    renderApp();
    await waitForReady();
    await waitFor(() => expect(currentApp().state.orders).toHaveLength(1));

    const serverOrder = makeOrder({
      version: 5,
      status: "ready",
      updatedAt: Date.parse("2026-12-22T10:20:00.000Z"),
    });
    apiMocks.fetchOrders.mockResolvedValue([serverOrder]);

    await act(async () => {
      await currentApp().updateOrderStatus(order.id, "pending");
    });

    expect(apiMocks.updateOrderStatusRemote).toHaveBeenCalledWith(
      order.id,
      "pending",
      undefined,
      undefined,
      2,
    );
    expect(apiMocks.fetchOrders).toHaveBeenCalledTimes(2);
    expect(apiMocks.getPendingOrderRemote).toHaveBeenCalledTimes(2);
    const current = currentApp().state.orders.find((o) => o.id === order.id);
    expect(current?.status).toBe("ready");
    expect(current?.version).toBe(5);
  });

  it("sends the composer idempotency key and does not duplicate the table order in state", async () => {
    const tableOrder = makeOrder({
      id: "33333333-3333-4333-8333-333333333333",
      code: "DT-2002",
      serviceType: "dine_in",
      tableNumber: 4,
      address: "Mesa 4 · Salón",
      waiter: "Luis",
    });
    apiMocks.placeTableOrderRemote.mockResolvedValue(tableOrder);

    renderApp();
    await waitForReady();

    const input = {
      tableNumber: 4,
      customerName: "Mesa 4",
      paymentMethod: "cash" as const,
      waiter: "Luis",
      items: [{ productId: product.id, quantity: 1 }],
      idempotencyKey: "comanda-key-0001",
    };
    await act(async () => {
      await currentApp().placeTableOrder(input);
      await currentApp().placeTableOrder(input);
    });

    expect(apiMocks.placeTableOrderRemote).toHaveBeenCalledWith(input);
    expect(
      currentApp().state.orders.filter((o) => o.id === tableOrder.id),
    ).toHaveLength(1);
  });
});
