import { describe, expect, it, vi } from "vitest";
import {
  WHATSAPP_SYSTEM_CONFIRMER_ID,
  autoVerifyOrderFromWhatsApp,
  buildOrderVerificationReply,
  extractOrderCode,
} from "./whatsappOrderVerification.mjs";

const ENV = {
  SUPABASE_URL: "https://proyecto.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-secreta",
};

const ORDER = {
  id: "order-uuid",
  code: "DT-1049",
  phone: "3001234567",
  status: "pending",
  whatsapp_confirmed_at: null,
  whatsapp_confirmed_by: null,
  confirmation_expires_at: "2026-12-31T20:30:00.000Z",
};

function jsonResponse(data, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => data,
    text: async () => JSON.stringify(data),
  };
}

describe("extractOrderCode", () => {
  it("extrae el código DT-... sin importar mayúsculas o texto alrededor", () => {
    expect(extractOrderCode("Hola DomiTacos\nCódigo: DT-1049\nTotal: $50.000")).toBe("DT-1049");
    expect(extractOrderCode("confirmar pedido dt-77")).toBe("DT-77");
    expect(extractOrderCode("hola, quiero pedir")).toBe("");
    expect(extractOrderCode(null)).toBe("");
  });
});

describe("autoVerifyOrderFromWhatsApp", () => {
  it("no consulta Supabase si el mensaje no trae código", async () => {
    const fetchImpl = vi.fn();
    const result = await autoVerifyOrderFromWhatsApp({
      text: "hola",
      from: "573001234567",
      env: ENV,
      fetchImpl,
    });
    expect(result).toEqual({ attempted: false });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("confirma el pedido pendiente cuando coincide código y teléfono", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse([ORDER]))
      .mockResolvedValueOnce(
        jsonResponse([
          {
            ...ORDER,
            whatsapp_confirmed_at: "2026-12-31T20:05:00.000Z",
            whatsapp_confirmed_by: WHATSAPP_SYSTEM_CONFIRMER_ID,
          },
        ]),
      );
    const result = await autoVerifyOrderFromWhatsApp({
      text: "Código: DT-1049\nCliente: Ana",
      from: "573001234567",
      env: ENV,
      fetchImpl,
      now: Date.parse("2026-12-31T20:05:00.000Z"),
    });

    expect(result).toMatchObject({
      attempted: true,
      status: "confirmed",
      orderCode: "DT-1049",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const lookupUrl = fetchImpl.mock.calls[0][0];
    expect(lookupUrl).toContain("/rest/v1/orders?code=eq.DT-1049");
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe(
      "Bearer service-role-secreta",
    );

    const patchUrl = fetchImpl.mock.calls[1][0];
    expect(patchUrl).toContain(
      "/rest/v1/orders?id=eq.order-uuid&whatsapp_confirmed_by=is.null&status=eq.pending",
    );
    expect(fetchImpl.mock.calls[1][1].method).toBe("PATCH");
    const patchBody = JSON.parse(fetchImpl.mock.calls[1][1].body);
    expect(patchBody).toEqual({
      whatsapp_confirmed_at: "2026-12-31T20:05:00.000Z",
      whatsapp_confirmed_by: WHATSAPP_SYSTEM_CONFIRMER_ID,
    });
  });

  it("no confirma si el WhatsApp remitente no es el teléfono del pedido", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(jsonResponse([ORDER]));
    const result = await autoVerifyOrderFromWhatsApp({
      text: "DT-1049",
      from: "573009999999",
      env: ENV,
      fetchImpl,
      now: Date.parse("2026-12-31T20:05:00.000Z"),
    });
    expect(result.status).toBe("phone_mismatch");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("no confirma un pedido expirado ni uno ya confirmado", async () => {
    const expiredFetcher = vi.fn().mockResolvedValueOnce(jsonResponse([ORDER]));
    const expired = await autoVerifyOrderFromWhatsApp({
      text: "DT-1049",
      from: "573001234567",
      env: ENV,
      fetchImpl: expiredFetcher,
      now: Date.parse("2026-12-31T20:31:00.000Z"),
    });
    expect(expired.status).toBe("expired");
    expect(expiredFetcher).toHaveBeenCalledTimes(1);

    const confirmedFetcher = vi.fn().mockResolvedValueOnce(
      jsonResponse([
        {
          ...ORDER,
          whatsapp_confirmed_at: "2026-12-31T20:05:00.000Z",
          whatsapp_confirmed_by: "staff-id",
        },
      ]),
    );
    const already = await autoVerifyOrderFromWhatsApp({
      text: "DT-1049",
      from: "573001234567",
      env: ENV,
      fetchImpl: confirmedFetcher,
      now: Date.parse("2026-12-31T20:10:00.000Z"),
    });
    expect(already.status).toBe("already_confirmed");
    expect(confirmedFetcher).toHaveBeenCalledTimes(1);
  });

  it("devuelve not_found, not_configured y error sin romper el webhook", async () => {
    const notFoundFetcher = vi.fn().mockResolvedValueOnce(jsonResponse([]));
    expect(
      (
        await autoVerifyOrderFromWhatsApp({
          text: "DT-0001",
          from: "573001234567",
          env: ENV,
          fetchImpl: notFoundFetcher,
        })
      ).status,
    ).toBe("not_found");

    const missingEnv = await autoVerifyOrderFromWhatsApp({
      text: "DT-1049",
      from: "573001234567",
      env: {},
      fetchImpl: vi.fn(),
    });
    expect(missingEnv.status).toBe("not_configured");

    const failingFetcher = vi.fn().mockResolvedValue(
      jsonResponse({ message: "boom" }, false, 500),
    );
    const errorResult = await autoVerifyOrderFromWhatsApp({
      text: "DT-1049",
      from: "573001234567",
      env: ENV,
      fetchImpl: failingFetcher,
    });
    expect(errorResult.status).toBe("error");
  });
});

describe("buildOrderVerificationReply", () => {
  it("arma mensajes claros según el resultado", () => {
    const confirmed = buildOrderVerificationReply({
      status: "confirmed",
      orderCode: "DT-1049",
    });
    expect(confirmed).toContain("DT-1049");
    expect(confirmed).toContain("verificado por WhatsApp");
    expect(confirmed).toContain("cocina");

    expect(
      buildOrderVerificationReply({ status: "expired", orderCode: "DT-1049" }),
    ).toContain("expiró");
    expect(
      buildOrderVerificationReply(
        { status: "phone_mismatch", orderCode: "DT-1049" },
        { appUrl: "https://domitacos.test" },
      ),
    ).toContain("no coincide con el número registrado");
    expect(
      buildOrderVerificationReply(
        { status: "expired", orderCode: "DT-1049" },
        { appUrl: "https://domitacos.test" },
      ),
    ).toContain("https://domitacos.test");
    expect(
      buildOrderVerificationReply({ status: "not_found", code: "DT-0001" }),
    ).toContain("No encontramos el pedido");
  });
});
