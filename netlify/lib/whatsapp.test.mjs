import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_VERIFY_TOKEN,
  buildBotReply,
  diagnoseWhatsApp,
  extractIncomingMessages,
  isValidMetaSignature,
  sendWhatsAppText,
  tokensMatch,
  verifyWebhookChallenge,
} from "./whatsapp.mjs";

const EXPECTED_WELCOME = [
  "🌮 ¡Hola! ¡Bienvenido a Tacos Xochimilco! 🇲🇽🔥",
  "",
  "¡Nos alegra que nos escribas! ❤️",
  "",
  "En nuestra página web encontrarás todo nuestro menú, podrás conocer nuestros productos y realizar tu pedido a domicilio de manera rápida y sencilla.",
  "",
  "🛒 ¡Mira nuestro menú y haz tu pedido aquí!",
  "",
  "👉 https://domitacosapp.netlify.app",
  "",
  "📲 ¡Selecciona tus tacos favoritos, realiza tu pedido y nosotros nos encargamos de llevarlos hasta tu puerta!",
  "",
  "¡En DomiTacos el antojo se convierte en felicidad! 🌮🔥",
].join("\n");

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
        display_phone_number: "573219954827",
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
      displayPhoneNumber: "573219954827",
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

describe("buildBotReply", () => {
  it("responde exactamente el mensaje de bienvenida a cualquier entrada", () => {
    expect(buildBotReply("hola")).toBe(EXPECTED_WELCOME);
    expect(buildBotReply("menú")).toBe(EXPECTED_WELCOME);
    expect(buildBotReply("domicilio")).toBe(EXPECTED_WELCOME);
    expect(buildBotReply("DT-1049")).toBe(EXPECTED_WELCOME);
    expect(buildBotReply("")).toBe(EXPECTED_WELCOME);
    expect(buildBotReply("cualquier cosa")).toBe(EXPECTED_WELCOME);
  });

  it("incluye el nombre del negocio, el enlace y los emojis solicitados", () => {
    const reply = buildBotReply("lo que sea");
    expect(reply).toContain("Tacos Xochimilco");
    expect(reply).toContain("https://domitacosapp.netlify.app");
    expect(reply).toContain("🌮");
    expect(reply).toContain("🇲🇽🔥");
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
