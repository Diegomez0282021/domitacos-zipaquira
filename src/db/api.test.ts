import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("./client", () => ({
  requireSupabase: () => ({ rpc }),
}));

import { confirmCustomerWhatsappRemote, confirmWhatsappRemote } from "./api";

describe("confirmWhatsappRemote", () => {
  beforeEach(() => {
    rpc.mockReset();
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

describe("confirmCustomerWhatsappRemote", () => {
  beforeEach(() => {
    rpc.mockReset();
  });

  it("uses the customer confirmation RPC and returns persisted metadata", async () => {
    rpc.mockResolvedValue({
      data: [
        {
          whatsapp_confirmed_at: "2026-12-12T10:05:00.000Z",
          whatsapp_confirmed_by: "customer-id",
        },
      ],
      error: null,
    });

    await expect(confirmCustomerWhatsappRemote("order-id")).resolves.toEqual({
      confirmedAt: Date.parse("2026-12-12T10:05:00.000Z"),
      confirmedBy: "customer-id",
    });
    expect(rpc).toHaveBeenCalledWith("confirm_order_whatsapp_customer", {
      p_order_id: "order-id",
    });
  });

  it("translates denied or missing sessions into useful errors", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "permission denied" },
    });
    await expect(confirmCustomerWhatsappRemote("order-id")).rejects.toThrow(
      "No puedes validar este pedido por WhatsApp.",
    );

    rpc.mockResolvedValue({
      data: null,
      error: { code: "28000", message: "session required" },
    });
    await expect(confirmCustomerWhatsappRemote("order-id")).rejects.toThrow(
      "Necesitas una sesión activa para validar el pedido.",
    );
  });
});
