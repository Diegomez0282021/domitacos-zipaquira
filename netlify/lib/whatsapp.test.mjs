import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_VERIFY_TOKEN,
  buildBotReply,
  diagnoseWhatsApp,
  extractIncomingMessages,
  extractOrderCode,
  isValidMetaSignature,
  sendWhatsAppText,
  tokensMatch,
  verifyWebhookChallenge,
} from "./whatsapp.mjs";

const APP_URL = "https://domitacosapp.netlify.app";

describe("verifyWebhookChallenge", () => {
  it("devuelve el challenge cuando el modo y el token coinciden", () => {
    const result = verifyWebhookChallenge({
      mode: "subscribe",
      token: "secreto",
      challenge: "12345",
      expectedToken: "secreto",
    });
    expect(result).toEqual({ ok: true, status: 200, body: "12345" });
  });

  it("rechaza con 403 si el token no coincide", () => {
    const result = verifyWebhookChallenge({
      mode: "subscribe",
      token: "otro",
      challenge: "12345",
      expectedToken: "secreto",
    });
    expect(result.ok).toBe(false);
    expect(result.status).toBe(403);
  });

  it("rechaza con 403 si el modo no es subscribe", () => {
    const result = verifyWebhookChallenge({
      mode: "unsubscribe",
      token: "secreto",
      challenge: "12345",
      expectedToken: "secreto",
    });
    expect(result.status).toBe(403);
  });

  it("avisa con 500 si falta el token esperado", () => {
    const result = verifyWebhookChallenge({
      mode: "subscribe",
      token: "secreto",
      challenge: "12345",
      expectedToken: "",
    });
    expect(result.status).toBe(500);
  });

  it("incluye un token por defecto para el primer enlace con Meta", () => {
    const result = verifyWebhookChallenge({
      mode: "subscribe",
      token: DEFAULT_VERIFY_TOKEN,
      challenge: "54321",
      expectedToken: DEFAULT_VERIFY_TOKEN,
    });
    expect(result).toEqual({ ok: true, status: 200, body: "54321" });
  });
});

describe("tokensMatch", () => {
  it("compara tokens sin filtrar su valor", () => {
    expect(tokensMatch("abc", "abc")).toBe(true);
    expect(tokensMatch("abc", "abd")).toBe(false);
    expect(tokensMatch("", "abc")).toBe(false);
    expect(tokensMatch(null, "abc")).toBe(false);
  });
});

describe("diagnoseWhatsApp", () => {
  it("reporta variables faltantes sin llamar a Graph API", async () => {
    const fetchImpl = vi.fn();
    const report = await diagnoseWhatsApp({
      env: { WHATSAPP_APP_SECRET: "secret" },
      fetchImpl,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(report.env).toMatchObject({
      verifyToken: false,
      appSecret: true,
      token: false,
      phoneNumberId: false,
    });
    expect(report.graph.skipped).toBe(true);
  });

  it("valida el token y el Phone Number ID contra Graph API", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        display_phone_number: "573105552214",
        verified_name: "DomiTacos",
        quality_rating: "GREEN",
      }),
    });
    const report = await diagnoseWhatsApp({
      env: {
        WHATSAPP_TOKEN: "EAA-secreto-123",
        WHATSAPP_PHONE_NUMBER_ID: "123",
        WHATSAPP_APP_SECRET: "secret",
      },
      fetchImpl,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://graph.facebook.com/v21.0/123?fields=display_phone_number,verified_name,quality_rating",
      { headers: { Authorization: "Bearer EAA-secreto-123" } },
    );
    expect(report.graph.ok).toBe(true);
    expect(report.graph.phone).toMatchObject({
      displayPhoneNumber: "573105552214",
      verifiedName: "DomiTacos",
    });
    expect(JSON.stringify(report)).not.toContain("EAA-secreto-123");
  });

  it("expone el error de Graph API cuando el token venció", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({
        error: { message: "Error validating access token", code: 190 },
      }),
    });
    const report = await diagnoseWhatsApp({
      env: {
        WHATSAPP_TOKEN: "expired",
        WHATSAPP_PHONE_NUMBER_ID: "123",
      },
      fetchImpl,
    });
    expect(report.graph.ok).toBe(false);
    expect(report.graph.status).toBe(401);
    expect(report.graph.code).toBe(190);
    expect(report.graph.error).toContain("access token");
  });
});

describe("isValidMetaSignature", () => {
  const secret = "app-secret";
  const body = JSON.stringify({ object: "whatsapp_business_account" });
  const valid = "sha256=" + createHmac("sha256", secret).update(body).digest("hex");

  it("acepta una firma válida", () => {
    expect(isValidMetaSignature(body, valid, secret)).toBe(true);
  });

  it("rechaza una firma inválida o ausente", () => {
    expect(isValidMetaSignature(body, "sha256=deadbeef", secret)).toBe(false);
    expect(isValidMetaSignature(body, null, secret)).toBe(false);
    expect(isValidMetaSignature(body, valid, "")).toBe(false);
  });
});

describe("extractIncomingMessages", () => {
  it("extrae mensajes de texto, botones e interactivos con el nombre del contacto", () => {
    const payload = {
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: "PHONE_ID" },
                contacts: [{ wa_id: "573001112233", profile: { name: "Ana" } }],
                messages: [
                  {
                    from: "573001112233",
                    id: "wamid.1",
                    type: "text",
                    text: { body: "Hola" },
                  },
                  {
                    from: "573001112233",
                    id: "wamid.2",
                    type: "interactive",
                    interactive: { button_reply: { title: "Menú" } },
                  },
                  {
                    from: "573001112233",
                    id: "wamid.3",
                    type: "image",
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const messages = extractIncomingMessages(payload);
    expect(messages).toHaveLength(3);
    expect(messages[0]).toMatchObject({
      from: "573001112233",
      name: "Ana",
      text: "Hola",
      messageId: "wamid.1",
      phoneNumberId: "PHONE_ID",
    });
    expect(messages[1].text).toBe("Menú");
    expect(messages[2].text).toBe("");
  });

  it("ignora payloads que no son de WhatsApp", () => {
    expect(extractIncomingMessages({ object: "page" })).toEqual([]);
    expect(extractIncomingMessages(null)).toEqual([]);
  });
});

describe("extractOrderCode", () => {
  it("encuentra el código sin importar mayúsculas o guion", () => {
    expect(extractOrderCode("Quiero confirmar mi pedido Código: DT-1049")).toBe(
      "DT-1049",
    );
    expect(extractOrderCode("dt 1050")).toBe("DT-1050");
    expect(extractOrderCode("hola")).toBeNull();
  });
});

describe("buildBotReply", () => {
  it("responde con acuse cuando hay código de pedido", () => {
    const reply = buildBotReply("Código: DT-1049", { appUrl: APP_URL });
    expect(reply).toContain("DT-1049");
    expect(reply).toContain(APP_URL);
  });

  it("responde el menú con enlace a la app", () => {
    const reply = buildBotReply("menú", { appUrl: `${APP_URL}/` });
    expect(reply).toContain("menú completo");
    expect(reply).toContain(APP_URL);
  });

  it("responde domicilio, horario y ubicación", () => {
    expect(buildBotReply("domicilio")).toContain("$6.000");
    expect(buildBotReply("horario")).toContain("12:00 p.m.");
    expect(buildBotReply("dónde quedan")).toContain("Calle 4 # 6-12");
  });

  it("pide el código cuando consultan el estado sin código", () => {
    expect(buildBotReply("estado de mi pedido")).toContain("DT-1049");
  });

  it("responde asesor y saludo", () => {
    expect(buildBotReply("quiero hablar con un asesor")).toContain("equipo");
    expect(buildBotReply("hola")).toContain("asistente");
  });

  it("responde con menú de opciones para texto desconocido o vacío", () => {
    expect(buildBotReply("xdxd")).toContain("Puedo ayudarte");
    expect(buildBotReply("")).toContain("solo puedo leer mensajes de texto");
  });
});

describe("sendWhatsAppText", () => {
  it("envía el mensaje con el formato de la Cloud API", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ messages: [{ id: "wamid.1" }] }),
    });

    const result = await sendWhatsAppText({
      to: "573001112233",
      text: "Hola",
      phoneNumberId: "PHONE_ID",
      token: "TOKEN",
      replyToMessageId: "wamid.in",
      fetchImpl,
    });

    expect(result.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://graph.facebook.com/v21.0/PHONE_ID/messages",
      expect.objectContaining({ method: "POST" }),
    );
    const requestBody = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(requestBody).toMatchObject({
      messaging_product: "whatsapp",
      to: "573001112233",
      type: "text",
      text: { preview_url: false, body: "Hola" },
      context: { message_id: "wamid.in" },
    });
  });

  it("devuelve error cuando la API responde mal", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => "Invalid OAuth access token",
    });
    const result = await sendWhatsAppText({
      to: "573001112233",
      text: "Hola",
      phoneNumberId: "PHONE_ID",
      token: "TOKEN",
      fetchImpl,
    });
    expect(result).toMatchObject({ ok: false, status: 401 });
  });
});
