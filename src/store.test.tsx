// @vitest-environment jsdom

import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProvider, useApp } from "./store";
import { seedBranchNews, seedBranches, NORTH_BRANCH_ID } from "./data";
import type { CustomerDetails, Order, Product } from "./types";

const apiMocks = vi.hoisted(() => ({
  cancelPendingOrderRemote: vi.fn(),
  cleanupExpiredOrdersRemote: vi.fn(),
  ensureClientSession: vi.fn(),
  fetchBranches: vi.fn(),
  fetchBranchNews: vi.fn(),
  fetchBusinessSettings: vi.fn(),
  fetchOrders: vi.fn(),
  fetchProducts: vi.fn(),
  fetchReviews: vi.fn(),
  fetchStaff: vi.fn(),
  getCustomerSession: vi.fn(),
  getPendingOrderRemote: vi.fn(),
  getStaffSession: vi.fn(),
  insertBranchNewsRemote: vi.fn(),
  insertStaffRemote: vi.fn(),
  placeOrderRemote: vi.fn(),
  placeTableOrderRemote: vi.fn(),
  updateOrderStatusRemote: vi.fn(),
  updateStaffMemberRemote: vi.fn(),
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
    apiMocks.fetchBranches.mockResolvedValue(
      seedBranches.map((branch) => ({
        ...branch,
        hours: "Lunes a domingo||00:00 – 24:00",
      })),
    );
    apiMocks.fetchBranchNews.mockResolvedValue(seedBranchNews);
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
      "zipaquira-centro",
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
      "zipaquira-centro",
    );
    expect(apiMocks.fetchOrders).toHaveBeenCalledTimes(2);
    expect(apiMocks.getPendingOrderRemote).toHaveBeenCalledTimes(2);
    const current = currentApp().state.orders.find((o) => o.id === order.id);
    expect(current?.status).toBe("ready");
    expect(current?.version).toBe(5);
  });

  it("falls back to ready then delivered when the database does not allow direct pending to delivered", async () => {
    const order = makeOrder({
      version: 2,
      status: "pending",
      serviceType: "dine_in",
      tableNumber: 4,
    });
    apiMocks.fetchOrders.mockResolvedValue([order]);
    const transitionError = new Error(
      "Ese cambio de estado no está permitido para este pedido.",
    ) as Error & { code?: string };
    transitionError.code = "23514";
    apiMocks.updateOrderStatusRemote
      .mockRejectedValueOnce(transitionError)
      .mockResolvedValueOnce({
        id: order.id,
        status: "ready",
        version: 3,
        updatedAt: Date.parse("2026-12-22T10:10:00.000Z"),
        applied: true,
      })
      .mockResolvedValueOnce({
        id: order.id,
        status: "delivered",
        version: 4,
        updatedAt: Date.parse("2026-12-22T10:11:00.000Z"),
        applied: true,
      });

    renderApp();
    await waitForReady();
    await waitFor(() => expect(currentApp().state.orders).toHaveLength(1));

    let ok = false;
    await act(async () => {
      ok = await currentApp().updateOrderStatus(order.id, "delivered");
    });

    expect(ok).toBe(true);
    expect(apiMocks.updateOrderStatusRemote).toHaveBeenNthCalledWith(
      1,
      order.id,
      "delivered",
      undefined,
      undefined,
      2,
      "zipaquira-centro",
    );
    expect(apiMocks.updateOrderStatusRemote).toHaveBeenNthCalledWith(
      2,
      order.id,
      "ready",
      undefined,
      undefined,
      2,
      "zipaquira-centro",
    );
    expect(apiMocks.updateOrderStatusRemote).toHaveBeenNthCalledWith(
      3,
      order.id,
      "delivered",
      undefined,
      undefined,
      3,
      "zipaquira-centro",
    );
    const current = currentApp().state.orders.find((o) => o.id === order.id);
    expect(current?.status).toBe("delivered");
    expect(current?.version).toBe(4);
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

    expect(apiMocks.placeTableOrderRemote).toHaveBeenCalledWith({
      ...input,
      branchId: "zipaquira-centro",
    });
    expect(
      currentApp().state.orders.filter((o) => o.id === tableOrder.id),
    ).toHaveLength(1);
  });

  it("requires a branch choice, clears the cart on switch, and loads only that branch's data", async () => {
    const centroProduct = { ...product, id: "taco-centro", branchId: "zipaquira-centro" };
    const norteProduct = {
      ...product,
      id: "taco-norte",
      name: "Taco Norte",
      branchId: NORTH_BRANCH_ID,
    };
    apiMocks.fetchProducts.mockImplementation(async (branchId: string) =>
      branchId === NORTH_BRANCH_ID ? [norteProduct] : [centroProduct],
    );

    renderApp();
    await waitForReady();
    await waitFor(() => expect(currentApp().state.products).toHaveLength(1));

    expect(currentApp().branchConfirmed).toBe(false);
    expect(currentApp().state.activeBranchId).toBe("zipaquira-centro");

    act(() => {
      currentApp().addToCart(centroProduct.id, 2);
    });
    await waitFor(() => expect(currentApp().state.cart).toHaveLength(1));

    await act(async () => {
      await currentApp().chooseBranch(NORTH_BRANCH_ID);
    });

    await waitFor(() =>
      expect(currentApp().state.activeBranchId).toBe(NORTH_BRANCH_ID),
    );
    await waitFor(() =>
      expect(currentApp().state.products.map((item) => item.id)).toEqual([
        "taco-norte",
      ]),
    );
    expect(currentApp().branchConfirmed).toBe(true);
    expect(currentApp().state.cart).toEqual([]);
    expect(apiMocks.fetchProducts).toHaveBeenCalledWith(NORTH_BRANCH_ID);
    expect(JSON.parse(window.localStorage.getItem("domitacos-branch-v1") ?? "{}")).toEqual({
      branchId: NORTH_BRANCH_ID,
      confirmed: true,
    });
  });

  it("locks kitchen/taquero to the admin-assigned branch even with a saved preference", async () => {
    window.localStorage.setItem(
      "domitacos-branch-v1",
      JSON.stringify({ branchId: "zipaquira-centro", confirmed: true }),
    );
    apiMocks.getStaffSession.mockResolvedValue({
      id: "staff-kitchen",
      email: "cocina@domitacos.co",
      role: "kitchen",
      fullName: "Daniela Rincón",
      branchId: NORTH_BRANCH_ID,
    });
    apiMocks.fetchProducts.mockImplementation(async (branchId: string) => [
      { ...product, branchId },
    ]);

    renderApp();
    await waitForReady();
    await waitFor(() =>
      expect(currentApp().state.activeBranchId).toBe(NORTH_BRANCH_ID),
    );

    expect(currentApp().state.role).toBe("kitchen");
    expect(currentApp().canSwitchBranch).toBe(false);
    expect(currentApp().activeBranch?.id).toBe(NORTH_BRANCH_ID);
    expect(currentApp().storeInfo.phone).toBe("310 555 2215");
    expect(apiMocks.fetchOrders).toHaveBeenCalledWith(NORTH_BRANCH_ID);
    expect(apiMocks.fetchOrders).not.toHaveBeenCalledWith("zipaquira-centro");
    expect(apiMocks.fetchProducts).toHaveBeenCalledWith(NORTH_BRANCH_ID);
    expect(apiMocks.fetchProducts).not.toHaveBeenCalledWith("zipaquira-centro");
    expect(
      currentApp().state.products.every(
        (item) => item.branchId === NORTH_BRANCH_ID,
      ),
    ).toBe(true);

    await act(async () => {
      await currentApp().switchBranch("zipaquira-centro");
    });

    expect(currentApp().state.activeBranchId).toBe(NORTH_BRANCH_ID);
    expect(currentApp().activeBranch?.id).toBe(NORTH_BRANCH_ID);
    expect(apiMocks.fetchOrders).not.toHaveBeenCalledWith("zipaquira-centro");
    expect(apiMocks.fetchProducts).not.toHaveBeenCalledWith("zipaquira-centro");
  });

  it("locks mesero to the admin-assigned branch and keeps their orders scoped", async () => {
    window.localStorage.setItem(
      "domitacos-branch-v1",
      JSON.stringify({ branchId: NORTH_BRANCH_ID, confirmed: true }),
    );
    apiMocks.getStaffSession.mockResolvedValue({
      id: "staff-mesero",
      email: "mesero@domitacos.co",
      role: "mesero",
      fullName: "Kevin Torres",
      branchId: "zipaquira-centro",
    });
    const centroOrder = makeOrder({
      id: "22222222-2222-4222-8222-222222222222",
      branchId: "zipaquira-centro",
    });
    apiMocks.fetchOrders.mockImplementation(async (branchId: string) =>
      branchId === "zipaquira-centro" ? [centroOrder] : [],
    );

    renderApp();
    await waitForReady();
    await waitFor(() =>
      expect(currentApp().state.activeBranchId).toBe("zipaquira-centro"),
    );

    expect(currentApp().state.role).toBe("mesero");
    expect(currentApp().canSwitchBranch).toBe(false);
    expect(apiMocks.fetchOrders).toHaveBeenCalledWith("zipaquira-centro");
    expect(apiMocks.fetchOrders).not.toHaveBeenCalledWith(NORTH_BRANCH_ID);
    await waitFor(() =>
      expect(currentApp().state.orders.map((order) => order.id)).toEqual([
        centroOrder.id,
      ]),
    );

    await act(async () => {
      await currentApp().switchBranch(NORTH_BRANCH_ID);
    });

    expect(currentApp().state.activeBranchId).toBe("zipaquira-centro");
    expect(currentApp().state.orders.map((order) => order.id)).toEqual([
      centroOrder.id,
    ]);
    expect(apiMocks.fetchOrders).not.toHaveBeenCalledWith(NORTH_BRANCH_ID);
  });

  it("lets admin and superadmin switch branches to review per-branch statistics", async () => {
    apiMocks.getStaffSession.mockResolvedValue({
      id: "staff-superadmin",
      email: "superadmin@domitacos.co",
      role: "superadmin",
      fullName: "Alejandra Ríos",
      branchId: null,
    });
    apiMocks.fetchProducts.mockImplementation(async (branchId: string) => [
      { ...product, id: `taco-${branchId}`, branchId },
    ]);
    const centroOrder = makeOrder({
      id: "33333333-3333-4333-8333-333333333333",
      branchId: "zipaquira-centro",
      total: 36000,
    });
    const norteOrder = makeOrder({
      id: "44444444-4444-4444-8444-444444444444",
      branchId: NORTH_BRANCH_ID,
      total: 42000,
    });
    apiMocks.fetchOrders.mockImplementation(async (branchId: string) =>
      branchId === NORTH_BRANCH_ID ? [norteOrder] : [centroOrder],
    );

    renderApp();
    await waitForReady();
    await waitFor(() =>
      expect(currentApp().state.activeBranchId).toBe("zipaquira-centro"),
    );
    expect(currentApp().canSwitchBranch).toBe(true);
    await waitFor(() =>
      expect(currentApp().state.orders.map((order) => order.id)).toEqual([
        centroOrder.id,
      ]),
    );

    await act(async () => {
      await currentApp().switchBranch(NORTH_BRANCH_ID);
    });
    await waitFor(() =>
      expect(currentApp().state.activeBranchId).toBe(NORTH_BRANCH_ID),
    );
    await waitFor(() =>
      expect(currentApp().state.orders.map((order) => order.id)).toEqual([
        norteOrder.id,
      ]),
    );
    expect(currentApp().canSwitchBranch).toBe(true);
    expect(currentApp().state.products.map((item) => item.branchId)).toEqual([
      NORTH_BRANCH_ID,
    ]);
    expect(apiMocks.fetchOrders).toHaveBeenCalledWith(NORTH_BRANCH_ID);
  });

  it("lets the admin assign a Domiciliario to another branch and switch branches", async () => {
    apiMocks.getStaffSession.mockResolvedValue({
      id: "staff-admin",
      email: "admin@domitacos.co",
      role: "admin",
      fullName: "Valentina Ruiz",
      branchId: "zipaquira-centro",
    });
    renderApp();
    await waitForReady();

    expect(currentApp().canSwitchBranch).toBe(true);
    await act(async () => {
      await currentApp().switchBranch(NORTH_BRANCH_ID);
    });
    await waitFor(() =>
      expect(currentApp().state.activeBranchId).toBe(NORTH_BRANCH_ID),
    );

    await act(async () => {
      await currentApp().addStaffMember({
        id: "staff-domi",
        branchId: "zipaquira-centro",
        name: "Diego Ramírez",
        role: "Domiciliario",
        phone: "300 111 2233",
        shift: "12:00 p.m. – 8:00 p.m.",
        status: "active",
        deliveries: 0,
        rating: 5,
      });
    });
    expect(apiMocks.insertStaffRemote).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "staff-domi",
        role: "Domiciliario",
        branchId: "zipaquira-centro",
      }),
    );

    await act(async () => {
      await currentApp().updateStaffMember({
        id: "staff-domi",
        branchId: NORTH_BRANCH_ID,
        name: "Diego Ramírez",
        role: "Domiciliario",
        phone: "300 111 2233",
        shift: "12:00 p.m. – 8:00 p.m.",
        status: "active",
        deliveries: 0,
        rating: 5,
      });
    });
    expect(apiMocks.updateStaffMemberRemote).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "staff-domi",
        branchId: NORTH_BRANCH_ID,
      }),
    );
  });

  it("publishes the same news in both branches when branchIds are provided", async () => {
    renderApp();
    await waitForReady();
    apiMocks.fetchBranchNews.mockClear();

    const payload = {
      branchId: "zipaquira-centro",
      title: "Nuevo horario de fin de semana",
      body: "Ahora atendemos hasta las 11:00 p.m. en ambas sedes.",
      badge: "Aviso",
      ctaLabel: "Ver menú",
      isActive: true,
    };

    await act(async () => {
      await currentApp().addBranchNews(payload, [
        "zipaquira-centro",
        NORTH_BRANCH_ID,
      ]);
    });

    expect(apiMocks.insertBranchNewsRemote).toHaveBeenCalledTimes(2);
    expect(apiMocks.insertBranchNewsRemote).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        ...payload,
        branchId: "zipaquira-centro",
        publishedAt: expect.any(Number),
      }),
    );
    expect(apiMocks.insertBranchNewsRemote).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        ...payload,
        branchId: NORTH_BRANCH_ID,
        publishedAt: expect.any(Number),
      }),
    );
    expect(apiMocks.fetchBranchNews).toHaveBeenCalledTimes(1);
  });

  it("publishes news only in the current branch by default", async () => {
    renderApp();
    await waitForReady();
    apiMocks.fetchBranchNews.mockClear();

    await act(async () => {
      await currentApp().addBranchNews({
        branchId: NORTH_BRANCH_ID,
        title: "Promo de tacos",
        body: "Martes de 2x1 en tacos al pastor.",
        isActive: true,
      });
    });

    expect(apiMocks.insertBranchNewsRemote).toHaveBeenCalledTimes(1);
    expect(apiMocks.insertBranchNewsRemote).toHaveBeenCalledWith(
      expect.objectContaining({ branchId: NORTH_BRANCH_ID }),
    );
  });

  it("rejects delivery orders when the branch schedule is invalid", async () => {
    apiMocks.fetchProducts.mockResolvedValue([product]);
    apiMocks.fetchBranches.mockResolvedValue(
      seedBranches.map((branch) => ({
        ...branch,
        hours: "horario pendiente",
      })),
    );

    renderApp();
    await waitForReady();

    act(() => {
      currentApp().addToCart(product.id, 1);
    });
    await waitFor(() => expect(currentApp().state.cart).toHaveLength(1));

    await act(async () => {
      await expect(
        currentApp().placeOrder(customer, "cash", 0, "schedule-closed-key-0001"),
      ).rejects.toThrow(/No pudimos validar el horario de domicilios/);
    });
    expect(apiMocks.placeOrderRemote).not.toHaveBeenCalled();
    expect(currentApp().state.cart).toHaveLength(1);
  });

  it("allows dine-in orders even when the branch schedule is invalid", async () => {
    const created = makeOrder({
      serviceType: "dine_in",
      tableNumber: 5,
      address: "Mesa 5",
    });
    apiMocks.fetchProducts.mockResolvedValue([product]);
    apiMocks.fetchBranches.mockResolvedValue(
      seedBranches.map((branch) => ({
        ...branch,
        hours: "horario pendiente",
      })),
    );
    apiMocks.placeOrderRemote.mockResolvedValue(created);

    renderApp();
    await waitForReady();

    apiMocks.fetchProducts.mockResolvedValue([product]);
    act(() => {
      currentApp().addToCart(product.id, 1);
    });
    await waitFor(() => expect(currentApp().state.cart).toHaveLength(1));

    const dineInCustomer: CustomerDetails = {
      ...customer,
      serviceType: "dine_in",
      address: "Mesa 5",
      addressLatitude: undefined,
      addressLongitude: undefined,
    };

    await act(async () => {
      await currentApp().placeOrder(dineInCustomer, "cash", 0, "schedule-dinein-key");
    });

    expect(apiMocks.placeOrderRemote).toHaveBeenCalledTimes(1);
    expect(currentApp().state.orders.filter((o) => o.id === created.id)).toHaveLength(1);
  });
});
