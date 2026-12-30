import { createHmac, timingSafeEqual } from "node:crypto";

export const DEFAULT_APP_URL = "https://domitacosapp.netlify.app";

export const DEFAULT_VERIFY_TOKEN =
  "61b99df9e025976932019a84c312a3b09ae818a1a24893a54abd029e30772d00";

/**
 * Respuesta automática que se envía a cualquier mensaje entrante.
 */
export const WELCOME_REPLY = [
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

function safeCompare(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) {
    return false;
  }
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

export function tokensMatch(a, b) {
  return safeCompare(a, b);
}

/**
 * Valida la petición GET que Meta envía para verificar el webhook.
 */
export function verifyWebhookChallenge({ mode, token, challenge, expectedToken }) {
  if (!expectedToken) {
    return {
      ok: false,
      status: 500,
      body: "Configuración incompleta: falta WHATSAPP_VERIFY_TOKEN.",
    };
  }
  if (mode !== "subscribe" || !safeCompare(token, expectedToken)) {
    return { ok: false, status: 403, body: "Forbidden" };
  }
  if (!challenge) {
    return { ok: false, status: 400, body: "Falta hub.challenge." };
  }
  return { ok: true, status: 200, body: String(challenge) };
}

/**
 * Verifica la firma X-Hub-Signature-256 de Meta usando el App Secret.
 */
export function isValidMetaSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret || !signatureHeader || typeof rawBody !== "string") {
    return false;
  }
  const expected =
    "sha256=" +
    createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  return safeCompare(signatureHeader, expected);
}

function extractMessageText(message) {
  if (!message || typeof message !== "object") return "";
  switch (message.type) {
    case "text":
      return message.text?.body ?? "";
    case "button":
      return message.button?.text ?? message.button?.payload ?? "";
    case "interactive":
      return (
        message.interactive?.button_reply?.title ??
        message.interactive?.list_reply?.title ??
        ""
      );
    default:
      return message.text?.body ?? "";
  }
}

/**
 * Extrae los mensajes entrantes del payload de webhooks de WhatsApp.
 */
export function extractIncomingMessages(payload) {
  const incoming = [];
  if (!payload || payload.object !== "whatsapp_business_account") {
    return incoming;
  }

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};
      const phoneNumberId = value.metadata?.phone_number_id ?? "";
      const contacts = new Map(
        (value.contacts ?? []).map((contact) => [
          contact.wa_id,
          contact.profile?.name ?? "",
        ]),
      );

      for (const message of value.messages ?? []) {
        incoming.push({
          from: String(message.from ?? ""),
          name: contacts.get(message.from) ?? "",
          text: extractMessageText(message).trim(),
          messageId: message.id ?? "",
          phoneNumberId,
        });
      }
    }
  }

  return incoming;
}

/**
 * Devuelve siempre el mensaje de bienvenida, sin importar el texto recibido.
 */
export function buildBotReply() {
  return WELCOME_REPLY;
}

/**
 * Revisa qué variables existen y valida el token contra Graph API.
 * Nunca devuelve los valores de los secretos.
 */
export async function diagnoseWhatsApp({ env = process.env, fetchImpl = fetch } = {}) {
  const token = env.WHATSAPP_TOKEN || "";
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID || "";
  const graphVersion = env.WHATSAPP_GRAPH_VERSION || "v21.0";

  const report = {
    env: {
      verifyToken: Boolean(env.WHATSAPP_VERIFY_TOKEN),
      appSecret: Boolean(env.WHATSAPP_APP_SECRET),
      token: Boolean(token),
      phoneNumberId: Boolean(phoneNumberId),
      graphVersion,
      publicAppUrl: env.PUBLIC_APP_URL || DEFAULT_APP_URL,
    },
    graph: { ok: false, skipped: false, status: 0, error: "" },
  };

  if (!token || !phoneNumberId) {
    report.graph.skipped = true;
    report.graph.error = "Faltan WHATSAPP_TOKEN o WHATSAPP_PHONE_NUMBER_ID.";
    return report;
  }

  try {
    const response = await fetchImpl(
      `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    report.graph.status = response.status;
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (response.ok) {
      report.graph.ok = true;
      report.graph.phone = {
        displayPhoneNumber: data?.display_phone_number ?? "",
        verifiedName: data?.verified_name ?? "",
        qualityRating: data?.quality_rating ?? "",
      };
    } else {
      report.graph.error = data?.error?.message || `HTTP ${response.status}`;
      report.graph.code = data?.error?.code ?? null;
      report.graph.subcode = data?.error?.error_subcode ?? null;
    }
  } catch (error) {
    report.graph.error = error instanceof Error ? error.message : String(error);
  }

  return report;
}

/**
 * Envía una respuesta de texto libre por WhatsApp Cloud API.
 * Válido dentro de la ventana de servicio de 24 horas tras un mensaje entrante.
 */
export async function sendWhatsAppText({
  to,
  text,
  phoneNumberId,
  token,
  graphVersion = "v21.0",
  replyToMessageId,
  fetchImpl = fetch,
}) {
  if (!to || !text || !phoneNumberId || !token) {
    return { ok: false, error: "Faltan datos para enviar el mensaje." };
  }

  const body = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "text",
    text: { preview_url: false, body: text },
  };
  if (replyToMessageId) {
    body.context = { message_id: replyToMessageId };
  }

  const response = await fetchImpl(
    `https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );

  if (!response.ok) {
    let detail = "";
    try {
      detail = await response.text();
    } catch {
      detail = "";
    }
    return { ok: false, status: response.status, error: detail };
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { ok: true, data };
}
