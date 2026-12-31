import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_VERIFY_TOKEN,
  buildBotReply,
  diagnoseWhatsApp,
  extractIncomingMessages,
  isResumeCommand,
  isValidMetaSignature,
  sendWhatsAppList,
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
                    interactive: {
                      button_reply: { id: "order", title: "Hacer pedido" },
                    },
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
    expect(messages[1].text).toBe("Hacer pedido");
    expect(messages[1].replyId).toBe("order");
    expect(messages[2].text).toBe("");
    expect(messages[2].replyId).toBe("");
  });

  it("ignora payloads que no son de WhatsApp", () => {
    expect(extractIncomingMessages({ object: "page" })).toEqual([]);
    expect(extractIncomingMessages(null)).toEqual([]);
  });
});

describe("buildBotReply", () => {
  const atBogota = (iso) => new Date(iso);
  // Bogotá es UTC-5 todo el año.
  const OPEN_TIME = atBogota("2026-12-31T17:00:00Z"); // 12:00 p. m.
  const BEFORE_OPENING = atBogota("2026-12-31T16:59:00Z"); // 11:59 a. m.
  const CLOSING_TIME = atBogota("2027-01-01T02:00:00Z"); // 9:00 p. m.

  it("responde con el menú numerado a un saludo o texto no reconocido", () => {
    for (const text of ["hola", "", "cualquier cosa", "DT-1049", "opciones", "0"]) {
      const reply = buildBotReply(text);
      expect(reply).toMatchObject({ type: "text", intent: "menu" });
      expect(reply.text).toContain(EXPECTED_WELCOME);
      expect(reply.text).toContain("1. Horarios");
      expect(reply.text).toContain("2. Sedes y direcciones");
      expect(reply.text).toContain("3. Hacer pedido");
      expect(reply.text).toContain("4. Domicilios");
      expect(reply.text).toContain("5. Hablar con alguien");
      expect(reply.text).toContain("Escribe el número o la opción que necesites.");
    }
  });

  it("ejecuta cada opción del menú cuando el usuario responde con el número", () => {
    const hours = buildBotReply("1", { now: OPEN_TIME });
    expect(hours.intent).toBe("hours");
    expect(hours.text).toContain("Horario de atención");
    expect(hours.text).toContain("Abierto ahora");

    const branches = buildBotReply("2");
    expect(branches.intent).toBe("branches");
    expect(branches.text).toContain("Cra. 10a #506, Zipaquirá, Cundinamarca");
    expect(branches.text).toContain("Restaurante Xochimilco");

    const order = buildBotReply("3", { appUrl: "https://domitacos.test" });
    expect(order.intent).toBe("order");
    expect(order.text).toContain("https://domitacos.test");

    const coverage = buildBotReply("4");
    expect(coverage.intent).toBe("coverage");
    expect(coverage.text).toContain("únicamente dentro de Zipaquirá");

    const human = buildBotReply("5");
    expect(human.intent).toBe("human");
    expect(human.text).toContain("persona de nuestro equipo");
  });

  it("incluye una ayuda para volver a las opciones después de responder", () => {
    const reply = buildBotReply("2");
    expect(reply.text).toContain("Escribe *opciones* para ver el menú de nuevo.");
  });

  it("conserva el mensaje de bienvenida con el enlace y los emojis", () => {
    const reply = buildBotReply("hola");
    expect(reply.text).toContain("Tacos Xochimilco");
    expect(reply.text).toContain("https://domitacosapp.netlify.app");
    expect(reply.text).toContain("🌮");
    expect(reply.text).toContain("🇲🇽🔥");
  });

  it("dirige al enlace de la app cuando piden menú o hacer pedido", () => {
    for (const text of ["menú", "quiero hacer un pedido", "ver la carta", "precios", "3"]) {
      const reply = buildBotReply(text, { appUrl: "https://domitacos.test" });
      expect(reply).toMatchObject({ type: "text", intent: "order" });
      expect(reply.text).toContain("https://domitacos.test");
      expect(reply.text).toContain("haz tu pedido");
    }
  });

  it("dirige al enlace cuando eligen la opción de pedido desde la lista", () => {
    const reply = buildBotReply("Hacer pedido", {
      replyId: "order",
      appUrl: "https://domitacos.test",
    });
    expect(reply).toMatchObject({ type: "text", intent: "order" });
    expect(reply.text).toContain("https://domitacos.test");
  });

  it("responde el horario y si está abierto o cerrado", () => {
    const open = buildBotReply("horario", { now: OPEN_TIME });
    expect(open.intent).toBe("hours");
    expect(open.text).toContain("12:00 p. m. a 9:00 p. m.");
    expect(open.text).toContain("Abierto ahora");

    const before = buildBotReply("a qué hora abren", { now: BEFORE_OPENING });
    expect(before.text).toContain("Cerrado ahora");
    expect(before.text).toContain("Abrimos hoy a las 12:00 p. m.");

    const closed = buildBotReply("horario", { now: CLOSING_TIME });
    expect(closed.text).toContain("Cerrado ahora");
    expect(closed.text).toContain("Abrimos mañana a las 12:00 p. m.");
  });

  it("responde las dos sedes con sus direcciones y enlaces de Google Maps", () => {
    const reply = buildBotReply("dónde quedan las sedes");
    expect(reply.intent).toBe("branches");
    expect(reply.text).toContain("Café Estación (sede principal)");
    expect(reply.text).toContain("Cra. 10a #506, Zipaquirá, Cundinamarca");
    expect(reply.text).toContain("https://maps.app.goo.gl/tr4H78Ch5WT4TVgp7");
    expect(reply.text).toContain("Restaurante Xochimilco (sede secundaria)");
    expect(reply.text).toContain("Calle 3D # 13-12, Local 2C");
    expect(reply.text).toContain("Centro Comercial Nogal");
    expect(reply.text).toContain("Barrio San Pablo");
    expect(reply.text).toContain("google.com/maps");
  });

  it("responde la cobertura de domicilios solo en Zipaquirá", () => {
    const reply = buildBotReply("hacen domicilios", {
      appUrl: "https://domitacos.test",
    });
    expect(reply.intent).toBe("coverage");
    expect(reply.text).toContain("únicamente dentro de Zipaquirá");
    expect(reply.text).toContain("https://domitacos.test");
  });

  it("transfiere a un humano cuando lo solicitan", () => {
    for (const text of ["hablar con alguien", "quiero un asesor", "5"]) {
      const reply = buildBotReply(text);
      expect(reply).toMatchObject({ type: "text", intent: "human" });
      expect(reply.text).toContain("persona de nuestro equipo");
    }
    const byButton = buildBotReply("Hablar con alguien", { replyId: "human" });
    expect(byButton.intent).toBe("human");
  });

  it("combina respuestas cuando el mensaje pide varias cosas", () => {
    const reply = buildBotReply("horario y dirección", { now: OPEN_TIME });
    expect(reply.intent).toBe("hours+branches");
    expect(reply.text).toContain("Abierto ahora");
    expect(reply.text).toContain("Cra. 10a #506, Zipaquirá, Cundinamarca");
  });

  it("reconoce los comandos para reactivar el bot", () => {
    expect(isResumeCommand("menú")).toBe(true);
    expect(isResumeCommand("Opciones")).toBe(true);
    expect(isResumeCommand("hola")).toBe(false);
  });
});

describe("sendWhatsAppList", () => {
  it("envía una lista interactiva con la Cloud API", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ messages: [{ id: "wamid.2" }] }),
    });
    const sections = [
      {
        title: "Opciones",
        rows: [
          { id: "hours", title: "Horarios", description: "Horario de atención" },
          { id: "branches", title: "Sedes", description: "Direcciones" },
        ],
      },
    ];

    const result = await sendWhatsAppList({
      to: "573001112233",
      body: "¿En qué te ayudamos?",
      buttonText: "Ver opciones",
      sections,
      phoneNumberId: "PHONE_ID",
      token: "TOKEN",
      replyToMessageId: "wamid.in",
      fetchImpl,
    });

    expect(result.ok).toBe(true);
    const requestBody = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(requestBody).toMatchObject({
      messaging_product: "whatsapp",
      to: "573001112233",
      type: "interactive",
      context: { message_id: "wamid.in" },
    });
    expect(requestBody.interactive.type).toBe("list");
    expect(requestBody.interactive.action.button).toBe("Ver opciones");
    expect(requestBody.interactive.action.sections[0].rows).toHaveLength(2);
  });

  it("devuelve error cuando faltan datos", async () => {
    const result = await sendWhatsAppList({ to: "573001112233" });
    expect(result.ok).toBe(false);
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
