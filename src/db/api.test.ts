import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, from, storageFrom } = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  storageFrom: vi.fn(),
}));

vi.mock("./client", () => ({
  requireSupabase: () => ({
    rpc,
    from,
    storage: { from: storageFrom },
  }),
}));

import {
  confirmWhatsappRemote,
  deleteUnusedProductImagesRemote,
  getPendingOrderRemote,
  placeOrderRemote,
  placeTableOrderRemote,
  replaceProductImagesRemote,
  roleCanAccess,
  updateOrderStatusRemote,
  uploadBranchNewsImageRemote,
  uploadProductImageRemote,
} from "./api";

const orderRow = {
  id: "11111111-1111-4111-8111-111111111111",
  code: "DT-2001",
  created_at: "2026-12-22T10:00:00.000Z",
  updated_at: "2026-12-22T10:00:00.000Z",
  status: "pending",
  service_type: "delivery",
  table_number: null,
  customer_id: "22222222-2222-4222-8222-222222222222",
  customer_name: "Camila Restrepo",
  phone: "3124567890",
  address: "Calle 4 # 6-12, Zipaquirá",
  address_notes: "Torre 2",
  address_latitude: 5.026,
  address_longitude: -74.004,
  payment_method: "cash",
  subtotal: 30000,
  delivery_fee: 6000,
  total: 36000,
  tip: 0,
  eta_minutes: 38,
  courier: null,
  waiter: null,
  paid_at: null,
  table_released_at: null,
  whatsapp_confirmed_at: null,
  whatsapp_confirmed_by: null,
  version: 1,
};

const itemPayload = [
  {
    product_id: "taco-birria",
    name: "Taco de Birria",
    price: 15000,
    quantity: 2,
    notes: "",
    image: "images/taco.jpg",
  },
];

describe("roleCanAccess", () => {
  it("keeps each operational role in its own view", () => {
    expect(roleCanAccess("kitchen", "kitchen")).toBe(true);
    expect(roleCanAccess("mesero", "kitchen")).toBe(false);
    expect(roleCanAccess("delivery", "kitchen")).toBe(false);
    expect(roleCanAccess("admin", "kitchen")).toBe(false);

    expect(roleCanAccess("mesero", "mesero")).toBe(true);
    expect(roleCanAccess("delivery", "mesero")).toBe(false);
    expect(roleCanAccess("kitchen", "mesero")).toBe(false);

    expect(roleCanAccess("delivery", "delivery")).toBe(true);
    expect(roleCanAccess("mesero", "delivery")).toBe(false);
    expect(roleCanAccess("kitchen", "delivery")).toBe(false);
  });

  it("lets admins supervise every operational view except superadmin", () => {
    for (const view of ["client", "admin", "kitchen", "mesero", "delivery"] as const) {
      expect(roleCanAccess(view, "admin")).toBe(true);
    }
    expect(roleCanAccess("superadmin", "admin")).toBe(false);
  });

  it("lets superadmin open every view", () => {
    for (const view of [
      "client",
      "admin",
      "kitchen",
      "mesero",
      "delivery",
      "superadmin",
    ] as const) {
      expect(roleCanAccess(view, "superadmin")).toBe(true);
    }
  });
});

describe("confirmWhatsappRemote", () => {
  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
    from.mockReturnValue({
      select: vi.fn().mockResolvedValue({ data: [], error: null }),
    });
  });

  it("returns only the persisted timestamp and actor from the RPC", async () => {
    rpc.mockResolvedValue({
      data: [
        {
          whatsapp_confirmed_at: "2026-12-12T10:05:00.000Z",
          whatsapp_confirmed_by: "staff-profile-id",
        },
      ],
      error: null,
    });

    await expect(confirmWhatsappRemote("order-id")).resolves.toEqual({
      confirmedAt: Date.parse("2026-12-12T10:05:00.000Z"),
      confirmedBy: "staff-profile-id",
    });
    expect(rpc).toHaveBeenCalledWith("confirm_order_whatsapp", {
      p_order_id: "order-id",
    });
  });

  it("translates a denied role into a useful authorization error", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "permission denied" },
    });

    await expect(confirmWhatsappRemote("order-id")).rejects.toThrow(
      "Tu perfil no está autorizado para validar pedidos por WhatsApp.",
    );
  });

  it("rejects malformed or missing persisted confirmation data", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await expect(confirmWhatsappRemote("order-id")).rejects.toThrow(
      "Supabase no devolvió la confirmación guardada.",
    );

    rpc.mockResolvedValue({
      data: [
        {
          whatsapp_confirmed_at: "invalid date",
          whatsapp_confirmed_by: "staff-profile-id",
        },
      ],
      error: null,
    });
    await expect(confirmWhatsappRemote("order-id")).rejects.toThrow(
      "Supabase devolvió datos de confirmación inválidos.",
    );
  });
});

describe("placeOrderRemote idempotency", () => {
  const input = {
    serviceType: "delivery" as const,
    customerName: "Camila Restrepo",
    phone: "3124567890",
    address: "Calle 4 # 6-12, Zipaquirá",
    addressNotes: "Torre 2",
    addressLatitude: 5.026,
    addressLongitude: -74.004,
    paymentMethod: "cash" as const,
    tip: 0,
    etaMinutes: 38,
    items: [{ productId: "taco-birria", quantity: 2, notes: "" }],
    idempotencyKey: "checkout-key-0001",
  };

  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
    from.mockReturnValue({
      select: vi.fn().mockResolvedValue({ data: [], error: null }),
    });
  });

  it("sends the idempotency key to place_order and maps the returned order", async () => {
    rpc.mockResolvedValue({
      data: { order: orderRow, items: itemPayload },
      error: null,
    });

    const order = await placeOrderRemote(input);

    expect(rpc).toHaveBeenCalledWith(
      "place_order",
      expect.objectContaining({ p_idempotency_key: "checkout-key-0001" }),
    );
    expect(order.id).toBe(orderRow.id);
    expect(order.code).toBe("DT-2001");
    expect(order.version).toBe(1);
    expect(order.items).toHaveLength(1);
  });

  it("rejects an invalid key locally without calling the database", async () => {
    await expect(
      placeOrderRemote({ ...input, idempotencyKey: "short" }),
    ).rejects.toThrow("El pedido requiere una clave de idempotencia válida.");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("surfaces a key ownership rejection clearly", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "La clave de idempotencia no pertenece a este usuario" },
    });
    await expect(placeOrderRemote(input)).rejects.toThrow(
      "La clave de idempotencia no pertenece a esta sesión.",
    );
  });

  it("places table orders with their stable key, or generates one if omitted", async () => {
    rpc.mockResolvedValue({
      data: { order: orderRow, items: itemPayload },
      error: null,
    });
    await placeTableOrderRemote({
      tableNumber: 4,
      customerName: "Mesa 4",
      paymentMethod: "cash",
      waiter: "Luis",
      items: [{ productId: "taco-birria", quantity: 1 }],
      idempotencyKey: "comanda-key-0001",
    });
    expect(rpc).toHaveBeenLastCalledWith(
      "place_order",
      expect.objectContaining({
        p_service_type: "dine_in",
        p_table_number: 4,
        p_idempotency_key: "comanda-key-0001",
      }),
    );

    await placeTableOrderRemote({
      tableNumber: 4,
      customerName: "Mesa 4",
      paymentMethod: "cash",
      waiter: "Luis",
      items: [{ productId: "taco-birria", quantity: 1 }],
    });
    const generated = rpc.mock.calls.at(-1)?.[1]?.p_idempotency_key;
    expect(typeof generated).toBe("string");
    expect(generated.length).toBeGreaterThanOrEqual(8);
    expect(generated.length).toBeLessThanOrEqual(128);
  });
});

describe("getPendingOrderRemote", () => {
  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
    from.mockReturnValue({
      select: vi.fn().mockResolvedValue({ data: [], error: null }),
    });
  });

  it("recovers the pending order and its items from the RPC", async () => {
    rpc.mockResolvedValue({
      data: { order: orderRow, items: itemPayload },
      error: null,
    });

    const order = await getPendingOrderRemote();

    expect(rpc).toHaveBeenCalledWith("get_my_pending_order");
    expect(order?.id).toBe(orderRow.id);
    expect(order?.status).toBe("pending");
    expect(order?.items[0].productId).toBe("taco-birria");
    expect(order?.version).toBe(1);
  });

  it("returns null when the session has no pending order", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(getPendingOrderRemote()).resolves.toBeNull();

    rpc.mockResolvedValue({ data: [], error: null });
    await expect(getPendingOrderRemote()).resolves.toBeNull();
  });

  it("propagates database errors instead of inventing a recovered order", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "permission denied for function get_my_pending_order" },
    });
    await expect(getPendingOrderRemote()).rejects.toThrow(/permission denied/);
  });
});

describe("updateOrderStatusRemote", () => {
  beforeEach(() => {
    rpc.mockReset();
  });

  it("calls the transactional RPC with courier, paid_at and expected version", async () => {
    rpc.mockResolvedValue({
      data: {
        id: orderRow.id,
        status: "delivered",
        courier: "Luis",
        paid_at: "2026-12-22T11:00:00.000Z",
        version: 4,
        updated_at: "2026-12-22T11:00:00.000Z",
        applied: true,
      },
      error: null,
    });

    const result = await updateOrderStatusRemote(
      orderRow.id,
      "delivered",
      "Luis",
      Date.parse("2026-12-22T11:00:00.000Z"),
      3,
    );

    expect(rpc).toHaveBeenCalledWith("update_order_status", {
      p_order_id: orderRow.id,
      p_status: "delivered",
      p_courier: "Luis",
      p_paid_at: "2026-12-22T11:00:00.000Z",
      p_expected_version: 3,
    });
    expect(result).toEqual({
      id: orderRow.id,
      status: "delivered",
      courier: "Luis",
      paidAt: Date.parse("2026-12-22T11:00:00.000Z"),
      version: 4,
      updatedAt: Date.parse("2026-12-22T11:00:00.000Z"),
      applied: true,
    });
  });

  it("supports idempotent same-status responses with applied=false", async () => {
    rpc.mockResolvedValue({
      data: {
        id: orderRow.id,
        status: "ready",
        courier: null,
        paid_at: null,
        version: 2,
        updated_at: "2026-12-22T10:30:00.000Z",
        applied: false,
      },
      error: null,
    });

    const result = await updateOrderStatusRemote(
      orderRow.id,
      "ready",
      undefined,
      undefined,
      2,
    );

    expect(rpc).toHaveBeenCalledWith("update_order_status", {
      p_order_id: orderRow.id,
      p_status: "ready",
      p_courier: null,
      p_paid_at: null,
      p_expected_version: 2,
    });
    expect(result.applied).toBe(false);
    expect(result.version).toBe(2);
    expect(result.courier).toBeUndefined();
    expect(result.paidAt).toBeUndefined();
  });

  it.each([
    ["40001", /modificado por otra persona/i],
    ["23514", /no está permitido para este pedido/i],
    ["42501", /no está autorizado/i],
    ["P0002", /ya no existe/i],
  ])("translates database error %s into an actionable message", async (code, message) => {
    rpc.mockResolvedValue({
      data: null,
      error: { code, message: "database error" },
    });
    await expect(
      updateOrderStatusRemote(orderRow.id, "ready", undefined, undefined, 1),
    ).rejects.toThrow(message);
  });

  it("rejects malformed RPC results", async () => {
    rpc.mockResolvedValue({ data: { id: orderRow.id }, error: null });
    await expect(
      updateOrderStatusRemote(orderRow.id, "ready", undefined, undefined, 1),
    ).rejects.toThrow("Supabase devolvió datos inválidos del pedido actualizado.");
  });

  it("keeps the database code on version conflicts so the store can retry", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "40001", message: "database error" },
    });
    await expect(
      updateOrderStatusRemote(orderRow.id, "delivered", "Luis", undefined, 1),
    ).rejects.toMatchObject({ code: "40001" });
  });
});

describe("uploadProductImageRemote", () => {
  const upload = vi.fn();
  const getPublicUrl = vi.fn();

  beforeEach(() => {
    upload.mockReset();
    getPublicUrl.mockReset();
    storageFrom.mockReset();
    storageFrom.mockReturnValue({ upload, getPublicUrl });
  });

  it("uploads to the product-images bucket and returns the public URL", async () => {
    upload.mockResolvedValue({ data: { path: "products/taco-birria/foto.jpg" }, error: null });
    getPublicUrl.mockReturnValue({
      data: {
        publicUrl:
          "https://proyecto.supabase.co/storage/v1/object/public/product-images/products/taco-birria/foto.jpg",
      },
    });
    const image = new Blob(["foto"], { type: "image/jpeg" });

    const url = await uploadProductImageRemote("taco-birria", image, "jpg");

    expect(storageFrom).toHaveBeenCalledWith("product-images");
    expect(upload).toHaveBeenCalledWith(
      expect.stringMatching(/^products\/taco-birria\/[^/]+\.jpg$/),
      image,
      {
        contentType: "image/jpeg",
        cacheControl: "31536000",
        upsert: false,
      },
    );
    expect(getPublicUrl).toHaveBeenCalledWith(
      expect.stringMatching(/^products\/taco-birria\/[^/]+\.jpg$/),
    );
    expect(url).toContain("/storage/v1/object/public/product-images/");
  });

  it("translates a storage RLS rejection into an actionable message", async () => {
    upload.mockResolvedValue({
      data: null,
      error: {
        message: "new row violates row-level security policy",
        statusCode: "403",
      },
    });
    const image = new Blob(["foto"], { type: "image/jpeg" });

    await expect(
      uploadProductImageRemote("taco-birria", image, "jpg"),
    ).rejects.toThrow("Solo un administrador puede subir imágenes de productos.");
    expect(getPublicUrl).not.toHaveBeenCalled();
  });

  it("propagates other storage errors", async () => {
    upload.mockResolvedValue({
      data: null,
      error: { message: "Payload too large", statusCode: "413" },
    });
    const image = new Blob(["foto"], { type: "image/jpeg" });

    await expect(
      uploadProductImageRemote("taco-birria", image, "jpg"),
    ).rejects.toThrow("Payload too large");
  });
});

describe("uploadBranchNewsImageRemote", () => {
  const upload = vi.fn();
  const getPublicUrl = vi.fn();

  beforeEach(() => {
    upload.mockReset();
    getPublicUrl.mockReset();
    storageFrom.mockReset();
    storageFrom.mockReturnValue({ upload, getPublicUrl });
  });

  it("uploads news images to the news folder of the bucket", async () => {
    upload.mockResolvedValue({ data: { path: "news/zipaquira-centro/foto.jpg" }, error: null });
    getPublicUrl.mockReturnValue({
      data: {
        publicUrl:
          "https://proyecto.supabase.co/storage/v1/object/public/product-images/news/zipaquira-centro/foto.jpg",
      },
    });
    const image = new Blob(["menu"], { type: "image/jpeg" });

    const url = await uploadBranchNewsImageRemote("zipaquira-centro", image, "jpg");

    expect(storageFrom).toHaveBeenCalledWith("product-images");
    expect(upload).toHaveBeenCalledWith(
      expect.stringMatching(/^news\/zipaquira-centro\/[^/]+\.jpg$/),
      image,
      {
        contentType: "image/jpeg",
        cacheControl: "31536000",
        upsert: false,
      },
    );
    expect(url).toContain("/storage/v1/object/public/product-images/news/");
  });

  it("translates a storage RLS rejection into an actionable message", async () => {
    upload.mockResolvedValue({
      data: null,
      error: {
        message: "new row violates row-level security policy",
        statusCode: "403",
      },
    });
    const image = new Blob(["menu"], { type: "image/jpeg" });

    await expect(
      uploadBranchNewsImageRemote("zipaquira-centro", image, "jpg"),
    ).rejects.toThrow("Solo un administrador puede subir imágenes de novedades.");
    expect(getPublicUrl).not.toHaveBeenCalled();
  });
});

describe("replaceProductImagesRemote", () => {
  beforeEach(() => {
    rpc.mockReset();
  });

  it("sends the ordered gallery to the transactional RPC", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    const coverUrl =
      "https://proyecto.supabase.co/storage/v1/object/public/product-images/products/taco/a.jpg";

    await replaceProductImagesRemote("taco", [
      { id: "image-1", url: coverUrl },
      { id: "image-2", url: "images/nachos.jpg" },
    ]);

    expect(rpc).toHaveBeenCalledWith("replace_product_images", {
      p_product_id: "taco",
      p_images: [
        {
          image_url: coverUrl,
          storage_path: "products/taco/a.jpg",
          sort_order: 0,
        },
        {
          image_url: "images/nachos.jpg",
          storage_path: null,
          sort_order: 1,
        },
      ],
    });
  });

  it("translates an RLS rejection into an actionable message", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "permission denied" },
    });

    await expect(
      replaceProductImagesRemote("taco", [
        { id: "image-1", url: "images/taco.jpg" },
      ]),
    ).rejects.toThrow(
      "Solo un administrador puede administrar las fotos del producto.",
    );
  });
});

describe("deleteUnusedProductImagesRemote", () => {
  const getPublicUrl = vi.fn((path: string) => ({
    data: {
      publicUrl: `https://proyecto.supabase.co/storage/v1/object/public/product-images/${path}`,
    },
  }));
  const remove = vi.fn();

  function selectResult(data: unknown[]) {
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      limit: vi.fn(() => Promise.resolve({ data, error: null })),
    };
    return chain;
  }

  beforeEach(() => {
    from.mockReset();
    storageFrom.mockReset();
    remove.mockReset();
    getPublicUrl.mockClear();
    storageFrom.mockReturnValue({ getPublicUrl, remove });
  });

  it("keeps a file that is still referenced by another product or gallery", async () => {
    from.mockReturnValue(selectResult([{ id: "still-used" }]));

    await deleteUnusedProductImagesRemote(["products/taco/a.jpg"]);

    expect(remove).not.toHaveBeenCalled();
  });

  it("removes a file only after all reference checks return empty", async () => {
    from.mockReturnValue(selectResult([]));
    remove.mockResolvedValue({ data: [], error: null });

    await deleteUnusedProductImagesRemote([
      "products/taco/a.jpg",
      "products/taco/a.jpg",
      null,
    ]);

    expect(from).toHaveBeenCalledTimes(3);
    expect(remove).toHaveBeenCalledWith(["products/taco/a.jpg"]);
  });
});
