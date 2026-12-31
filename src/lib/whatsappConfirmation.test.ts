import { describe, expect, it } from "vitest";
import { orderFromRows, type OrderRow } from "../db/rows";
import {
  WHATSAPP_SYSTEM_CONFIRMER_ID,
  canConfirmWhatsapp,
  isAutomatedWhatsappConfirmation,
  isWhatsappConfirmationVerified,
} from "./whatsappConfirmation";

describe("WhatsApp confirmation authorization", () => {
  it("allows admin, superadmin, mesero, and delivery to confirm", () => {
    expect(canConfirmWhatsapp("admin")).toBe(true);
    expect(canConfirmWhatsapp("superadmin")).toBe(true);
    expect(canConfirmWhatsapp("mesero")).toBe(true);
    expect(canConfirmWhatsapp("delivery")).toBe(true);
    expect(canConfirmWhatsapp("client")).toBe(false);
    expect(canConfirmWhatsapp("kitchen")).toBe(false);
    expect(canConfirmWhatsapp(undefined)).toBe(false);
  });
});

describe("verified WhatsApp confirmation", () => {
  it("identifies automated WhatsApp webhook confirmations", () => {
    expect(isAutomatedWhatsappConfirmation(WHATSAPP_SYSTEM_CONFIRMER_ID)).toBe(
      true,
    );
    expect(isAutomatedWhatsappConfirmation("staff-profile-id")).toBe(false);
    expect(isAutomatedWhatsappConfirmation(undefined)).toBe(false);
    expect(
      isWhatsappConfirmationVerified({
        confirmedAt: 1_765_000_000_000,
        confirmedBy: WHATSAPP_SYSTEM_CONFIRMER_ID,
      }),
    ).toBe(true);
  });

  it("requires both a persisted timestamp and confirming staff identity", () => {
    expect(
      isWhatsappConfirmationVerified({
        confirmedAt: 1_765_000_000_000,
        confirmedBy: "staff-profile-id",
      }),
    ).toBe(true);
    expect(
      isWhatsappConfirmationVerified({
        confirmedAt: 1_765_000_000_000,
        confirmedBy: undefined,
      }),
    ).toBe(false);
    expect(
      isWhatsappConfirmationVerified({
        confirmedAt: undefined,
        confirmedBy: "staff-profile-id",
      }),
    ).toBe(false);
    expect(
      isWhatsappConfirmationVerified({
        confirmedAt: Number.NaN,
        confirmedBy: "staff-profile-id",
      }),
    ).toBe(false);
  });

  it("does not treat a legacy timestamp without an actor as verified", () => {
    const row = {
      id: "order-id",
      code: "DT-1049",
      created_at: "2026-12-12T10:00:00.000Z",
      updated_at: "2026-12-12T10:00:00.000Z",
      status: "pending",
      service_type: "delivery",
      table_number: null,
      customer_id: "customer-id",
      customer_name: "Test Customer",
      phone: "3000000000",
      address: "Calle 1",
      address_notes: "",
      payment_method: "cash",
      subtotal: 10000,
      delivery_fee: 0,
      total: 10000,
      tip: 0,
      eta_minutes: 30,
      courier: null,
      waiter: null,
      paid_at: null,
      table_released_at: null,
      whatsapp_confirmed_at: "2026-12-12T10:05:00.000Z",
      whatsapp_confirmed_by: null,
    } satisfies OrderRow & { whatsapp_confirmed_by: string | null };

    const order = orderFromRows(row, [], new Map());

    expect(order.whatsappConfirmedAt).toBeUndefined();
    expect(order.whatsappConfirmedBy).toBeUndefined();
  });

  it("maps persisted confirmation time and actor together", () => {
    const row = {
      id: "order-id",
      code: "DT-1049",
      created_at: "2026-12-12T10:00:00.000Z",
      updated_at: "2026-12-12T10:00:00.000Z",
      status: "pending",
      service_type: "delivery",
      table_number: null,
      customer_id: "customer-id",
      customer_name: "Test Customer",
      phone: "3000000000",
      address: "Calle 1",
      address_notes: "",
      payment_method: "cash",
      subtotal: 10000,
      delivery_fee: 0,
      total: 10000,
      tip: 0,
      eta_minutes: 30,
      courier: null,
      waiter: null,
      paid_at: null,
      table_released_at: null,
      whatsapp_confirmed_at: "2026-12-12T10:05:00.000Z",
      whatsapp_confirmed_by: "staff-profile-id",
    } satisfies OrderRow & { whatsapp_confirmed_by: string | null };

    const order = orderFromRows(row, [], new Map());

    expect(order.whatsappConfirmedAt).toBe(Date.parse(row.whatsapp_confirmed_at!));
    expect(order.whatsappConfirmedBy).toBe("staff-profile-id");
  });
});
