// @vitest-environment jsdom

import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProvider, useApp } from "./store";
import type { Order, Product } from "./types";

vi.mock("./data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./data")>();
  return {
    ...actual,
    seedBranches: actual.seedBranches.map((branch) => ({
      ...branch,
      hours: "Lunes a domingo||00:00 – 24:00",
    })),
  };
});

vi.mock("./db/client", () => ({
  dataMode: "local",
  supabase: null,
  requireSupabase: () => {
    throw new Error("Supabase no debe llamarse en modo local.");
  },
}));

const customer = {
  name: "Cliente Local",
  phone: "3001110000",
  serviceType: "delivery" as const,
  address: "Calle 1 # 1-01, Zipaquirá",
  addressNotes: "Casa",
  addressLatitude: 5.0,
  addressLongitude: -74.0,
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
  if (!latest) throw new Error("La app local de prueba aún no está montada.");
  return latest;
}

function availableProduct(): Product {
  const app = currentApp();
  const product = app.state.products.find(
    (item) =>
      item.available &&
      (!item.branchId || item.branchId === app.state.activeBranchId),
  );
  if (!product) throw new Error("El seed local no tiene productos disponibles.");
  return product;
}

async function addProductToCart(): Promise<Product> {
  const product = availableProduct();
  act(() => {
    currentApp().addToCart(product.id, 1);
  });
  await waitFor(() => expect(currentApp().state.cart).toHaveLength(1));
  return product;
}

async function placeDeliveryOrder(key: string): Promise<Order> {
  await addProductToCart();
  const placed = await act(async () =>
    currentApp().placeOrder(customer, "cash", 0, key),
  );
  if (!placed) throw new Error("No se pudo crear el pedido local.");
  return placed;
}

async function setLocalRole(role: ReturnType<typeof currentApp>["state"]["role"]) {
  await act(async () => {
    currentApp().setRole(role);
  });
}

function localOrder(orderId: string): Order {
  const order = currentApp().state.orders.find((item) => item.id === orderId);
  if (!order) throw new Error("El pedido local no existe en el estado.");
  return order;
}

describe("local/demo order integrity", () => {
  beforeEach(() => {
    window.localStorage.clear();
    latest = null;
  });

  afterEach(() => {
    cleanup();
  });

  it("deduplicates local checkout orders by idempotency key", async () => {
    renderApp();
    const product = await addProductToCart();

    const [first, second] = await act(async () =>
      Promise.all([
        currentApp().placeOrder(customer, "cash", 0, "local-checkout-key-0001"),
        currentApp().placeOrder(customer, "cash", 0, "local-checkout-key-0001"),
      ]),
    );

    expect(first).not.toBeNull();
    expect(second?.id).toBe(first?.id);
    expect(currentApp().state.cart).toHaveLength(0);
    expect(
      currentApp().state.orders.filter((order) => order.id === first?.id),
    ).toHaveLength(1);
    expect(
      currentApp().state.orders.find((order) => order.id === first?.id)?.items,
    ).toEqual([
      expect.objectContaining({ productId: product.id, quantity: 1 }),
    ]);

    const retry = await act(async () =>
      currentApp().placeOrder(customer, "cash", 0, "local-checkout-key-0001"),
    );
    expect(retry?.id).toBe(first?.id);
    expect(
      currentApp().state.orders.filter((order) => order.id === first?.id),
    ).toHaveLength(1);
  });

  it("deduplicates local table comandas by idempotency key", async () => {
    renderApp();
    const product = availableProduct();
    const input = {
      tableNumber: 4,
      customerName: "Mesa 4",
      paymentMethod: "cash" as const,
      waiter: "Luis",
      items: [{ productId: product.id, quantity: 1 }],
      idempotencyKey: "local-comanda-key-0001",
    };

    const [first, second] = await act(async () =>
      Promise.all([
        currentApp().placeTableOrder(input),
        currentApp().placeTableOrder(input),
      ]),
    );

    expect(first).not.toBeNull();
    expect(second?.id).toBe(first?.id);
    expect(
      currentApp().state.orders.filter((order) => order.id === first?.id),
    ).toHaveLength(1);

    const retry = await act(async () => currentApp().placeTableOrder(input));
    expect(retry?.id).toBe(first?.id);
    expect(
      currentApp().state.orders.filter((order) => order.id === first?.id),
    ).toHaveLength(1);
  });

  it("rejects invalid local transitions and keeps the order unchanged", async () => {
    renderApp();
    const order = await placeDeliveryOrder("local-status-key-0001");
    const originalUpdatedAt = order.updatedAt;

    await setLocalRole("client");
    await act(async () => {
      await expect(
        currentApp().updateOrderStatus(order.id, "ready"),
      ).resolves.toBe(false);
    });
    expect(localOrder(order.id).status).toBe("pending");

    await setLocalRole("kitchen");
    await act(async () => {
      await expect(
        currentApp().updateOrderStatus(order.id, "delivered"),
      ).resolves.toBe(false);
    });
    expect(localOrder(order.id).status).toBe("pending");

    // Un cliente no puede actualizar ni siquiera al mismo estado.
    await setLocalRole("client");
    await act(async () => {
      await expect(
        currentApp().updateOrderStatus(order.id, "pending"),
      ).resolves.toBe(false);
    });
    expect(localOrder(order.id).status).toBe("pending");
    expect(localOrder(order.id).updatedAt).toBe(originalUpdatedAt);

    // Mismo estado con rol de personal: éxito idempotente sin tocar updatedAt.
    await setLocalRole("kitchen");
    await act(async () => {
      await expect(
        currentApp().updateOrderStatus(order.id, "pending"),
      ).resolves.toBe(true);
    });
    expect(localOrder(order.id).status).toBe("pending");
    expect(localOrder(order.id).updatedAt).toBe(originalUpdatedAt);

    await act(async () => {
      await expect(
        currentApp().updateOrderStatus(order.id, "ready"),
      ).resolves.toBe(true);
    });
    expect(localOrder(order.id).status).toBe("ready");

    await act(async () => {
      await expect(
        currentApp().updateOrderStatus(order.id, "picked_up"),
      ).resolves.toBe(false);
    });
    expect(localOrder(order.id).status).toBe("ready");

    await setLocalRole("delivery");
    await act(async () => {
      await expect(
        currentApp().updateOrderStatus(order.id, "delivered"),
      ).resolves.toBe(false);
    });
    expect(localOrder(order.id).status).toBe("ready");

    await act(async () => {
      await expect(
        currentApp().updateOrderStatus(order.id, "picked_up", "Diego"),
      ).resolves.toBe(true);
    });
    await act(async () => {
      await expect(
        currentApp().updateOrderStatus(order.id, "delivered", "Diego"),
      ).resolves.toBe(false);
    });
    expect(localOrder(order.id).status).toBe("picked_up");

    await act(async () => {
      await expect(
        currentApp().updateOrderStatus(order.id, "on_the_way", "Diego"),
      ).resolves.toBe(true);
    });
    await act(async () => {
      await expect(
        currentApp().updateOrderStatus(order.id, "delivered", "Diego"),
      ).resolves.toBe(true);
    });
    expect(localOrder(order.id).status).toBe("delivered");

    await act(async () => {
      await expect(
        currentApp().updateOrderStatus(order.id, "ready", "Diego"),
      ).resolves.toBe(false);
    });
    expect(localOrder(order.id).status).toBe("delivered");
  });

  it("lets a mesero serve a pending dine-in comanda directly and blocks courier on dine-in", async () => {
    renderApp();
    const product = await addProductToCart();
    const order = await act(async () =>
      currentApp().placeOrder(
        {
          ...customer,
          serviceType: "dine_in",
          tableNumber: 5,
          address: "",
          addressLatitude: undefined,
          addressLongitude: undefined,
        },
        "cash",
        0,
        "local-dinein-key-0001",
      ),
    );
    if (!order) throw new Error("No se pudo crear la comanda local.");
    expect(order.items[0].productId).toBe(product.id);

    await setLocalRole("mesero");
    await act(async () => {
      await expect(
        currentApp().updateOrderStatus(order!.id, "delivered", "Mesero"),
      ).resolves.toBe(false);
    });
    expect(localOrder(order.id).status).toBe("pending");

    await act(async () => {
      await expect(
        currentApp().updateOrderStatus(order!.id, "delivered"),
      ).resolves.toBe(true);
    });
    expect(localOrder(order.id).status).toBe("delivered");
  });

  it("syncs shared product content across branches while keeping extras and availability per branch", async () => {
    renderApp();
    await waitFor(() => expect(currentApp().ready).toBe(true));

    const mainBranch = currentApp().state.branches.find(
      (branch) => branch.id === "zipaquira-centro",
    );
    expect(mainBranch?.name).toBe("DomiTacos Sede Principal");

    const alambre = currentApp().state.products.find(
      (product) => product.id === "alambre",
    );
    if (!alambre) throw new Error("El seed local no tiene el taco de alambre.");

    await act(async () => {
      await currentApp().switchBranch("zipaquira-norte");
    });
    await waitFor(() =>
      expect(currentApp().state.activeBranchId).toBe("zipaquira-norte"),
    );
    await act(async () => {
      await currentApp().toggleProductAvailability("alambre");
    });
    expect(
      currentApp().state.products.find((product) => product.id === "alambre")
        ?.available,
    ).toBe(false);

    await act(async () => {
      await currentApp().switchBranch("zipaquira-centro");
    });
    const sharedWithNewImage: Product = {
      ...alambre,
      image: "https://cdn.example/alambre-nuevo.jpg",
      images: [
        { id: "img-alambre-nueva", url: "https://cdn.example/alambre-nuevo.jpg" },
      ],
    };
    await act(async () => {
      await currentApp().saveProduct(sharedWithNewImage);
    });

    await act(async () => {
      await currentApp().switchBranch("zipaquira-norte");
    });
    expect(
      currentApp().state.products.find((product) => product.id === "alambre"),
    ).toMatchObject({
      image: "https://cdn.example/alambre-nuevo.jpg",
      available: false,
      isShared: true,
    });

    const extraNorth: Product = {
      ...alambre,
      id: "extra-solo-norte",
      name: "Extra solo Norte",
      isShared: false,
      image: "https://cdn.example/extra-norte.jpg",
      images: [{ id: "img-extra-norte", url: "https://cdn.example/extra-norte.jpg" }],
    };
    await act(async () => {
      await currentApp().saveProduct(extraNorth);
    });
    expect(
      currentApp().state.products.some(
        (product) => product.id === "extra-solo-norte",
      ),
    ).toBe(true);

    await act(async () => {
      await currentApp().switchBranch("zipaquira-centro");
    });
    expect(
      currentApp().state.products.some(
        (product) => product.id === "extra-solo-norte",
      ),
    ).toBe(false);
    expect(
      currentApp().state.products.find((product) => product.id === "alambre")
        ?.available,
    ).toBe(true);
  });

  it("rejects delivery orders when the branch hours are invalid", async () => {
    renderApp();
    await waitFor(() => expect(currentApp().ready).toBe(true));
    const app = currentApp();
    const branch = app.state.branches[0];
    if (!branch) throw new Error("El estado local no tiene sucursales.");
    await act(async () => {
      await app.updateBranch({ ...branch, hours: "horario pendiente" });
    });
    const product = availableProduct();
    await act(async () => {
      currentApp().addToCart(product.id, 1);
    });
    await waitFor(() => expect(currentApp().state.cart).toHaveLength(1));

    await act(async () => {
      await expect(
        currentApp().placeOrder(customer, "cash", 0, "local-schedule-closed-key-0001"),
      ).rejects.toThrow(/No pudimos validar el horario de domicilios/);
    });
    expect(currentApp().state.cart).toHaveLength(1);
  });
});
