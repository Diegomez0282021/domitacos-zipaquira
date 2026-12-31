import { createHmac, timingSafeEqual } from "node:crypto";

export const DEFAULT_APP_URL = "https://domitacosapp.netlify.app";

export const DEFAULT_VERIFY_TOKEN =
  "61b99df9e025976932019a84c312a3b09ae818a1a24893a54abd029e30772d00";

/**
 * Respuesta automática que se envía como bienvenida a cualquier mensaje entrante.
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

export const BUSINESS_HOURS = {
  label: "todos los días de 12:00 p. m. a 9:00 p. m.",
};

const BOGOTA_TIME_ZONE = "America/Bogota";
const OPENING_MINUTE = 12 * 60;
const CLOSING_MINUTE = 21 * 60;

const mapsLink = (address) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

export const BRANCHES = [
  {
    name: "Café Estación (sede principal)",
    address: "Cra. 10a #506, Zipaquirá, Cundinamarca",
    mapsUrl: "https://maps.app.goo.gl/tr4H78Ch5WT4TVgp7",
  },
  {
    name: "Restaurante Xochimilco (sede secundaria)",
    address:
      "Calle 3D # 13-12, Local 2C, Centro Comercial Nogal, Barrio San Pablo, Zipaquirá",
    mapsUrl: mapsLink(
      "Restaurante Xochimilco, Calle 3D # 13-12, Local 2C, Centro Comercial Nogal, Barrio San Pablo, Zipaquirá",
    ),
  },
];

export const MENU_TEXT = [
  "🌮 ¿En qué te ayudamos?",
  "",
  "1. Horarios",
  "2. Sedes y direcciones",
  "3. Hacer pedido",
  "4. Domicilios",
  "5. Hablar con alguien",
  "",
  "Escribe el número o la opción que necesites.",
].join("\n");

export const BOT_MENU_SECTIONS = [
  {
    title: "Opciones",
    rows: [
      {
        id: "hours",
        title: "Horarios",
        description: "Abierto o cerrado y horario de atención",
      },
      {
        id: "branches",
        title: "Sedes",
        description: "Direcciones y cómo llegar",
      },
      {
        id: "order",
        title: "Hacer pedido",
        description: "Menú y pedidos en la página web",
      },
      {
        id: "coverage",
        title: "Domicilios",
        description: "Zona de cobertura",
      },
      {
        id: "human",
        title: "Hablar con alguien",
        description: "Te atiende una persona del equipo",
      },
    ],
  },
];

const HUMAN_HANDOFF_REPLY = [
  "👋 ¡Claro que sí! En un momento una persona de nuestro equipo te atiende por este chat.",
  "",
  "El asistente automático queda en pausa mientras te respondemos.",
].join("\n");

const MENU_REPLY = `${WELCOME_REPLY}\n\n${MENU_TEXT}`;
const BACK_TO_MENU_HINT = "Escribe *opciones* para ver el menú de nuevo.";

const MENU_INTENT_ORDER = ["hours", "branches", "coverage", "order", "human"];
const MENU_INTENTS = new Set(MENU_INTENT_ORDER);
const NUMERIC_MENU = {
  "1": "hours",
  "2": "branches",
  "3": "order",
  "4": "coverage",
  "5": "human",
};
const RESUME_COMMANDS = new Set(["menu", "opciones", "bot", "inicio", "volver", "reiniciar"]);

const INTENT_PATTERNS = {
  hours:
    /\b(horarios?|horas?|abren|abre|cierran|cierra|abiertos?|cerrados?|atienden|jornada)\b/,
  branches:
    /\b(sedes?|direccion(es)?|ubicacion(es)?|donde (quedan?|estan?|es|queda|esta|se ubican?|los encuentro|las encuentro)|como llego|llegar|mapa|maps|locales?)\b/,
  coverage:
    /\b(domicilios?|envios?|envian?|envia|repartos?|cobertura|zonas?|mandan|traen|llevan|entregan|entrega)\b/,
  order:
    /\b(menus?|carta|catalogo|pedir|pedidos?|ordenar|orden|comprar|precios?|link|pagina|web|app|enlace)\b/,
  human: /\b(hablar con|asesor\w*|humanos?|humanas?|agente|persona|que me atienda|me atiende alguien|comunicarme con)\b/,
};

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

function extractReplyId(message) {
  if (!message || typeof message !== "object") return "";
  return (
    message.interactive?.button_reply?.id ??
    message.interactive?.list_reply?.id ??
    message.button?.payload ??
    ""
  );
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
          replyId: String(extractReplyId(message) ?? "").trim(),
          messageId: message.id ?? "",
          phoneNumberId,
        });
      }
    }
  }

  return incoming;
}

export function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isResumeCommand(text) {
  return RESUME_COMMANDS.has(normalizeText(text));
}

function detectIntents(normalizedText, replyId) {
  const id = String(replyId ?? "").trim().toLowerCase();
  if (MENU_INTENTS.has(id)) return [id];

  const numeric = NUMERIC_MENU[normalizedText];
  if (numeric) return [numeric];

  const intents = MENU_INTENT_ORDER.filter((intent) =>
    INTENT_PATTERNS[intent].test(normalizedText),
  );
  if (normalizedText === "0") return [];
  if (!intents.includes("branches") && normalizedText === "donde") {
    intents.push("branches");
  }
  return intents;
}

function bogotaMinuteOfDay(now) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) return null;

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: BOGOTA_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  return (hour === 24 ? 0 : hour) * 60 + minute;
}

function buildHoursReply(now) {
  const schedule = `🕐 *Horario de atención:* ${BUSINESS_HOURS.label}.`;
  const minute = bogotaMinuteOfDay(now);
  if (minute === null) return schedule;

  if (minute >= OPENING_MINUTE && minute < CLOSING_MINUTE) {
    return `${schedule}\n\n✅ Abierto ahora. ¡Te esperamos!`;
  }
  const openingDay = minute < OPENING_MINUTE ? "hoy" : "mañana";
  return `${schedule}\n\n🔴 Cerrado ahora. Abrimos ${openingDay} a las 12:00 p. m.`;
}

function buildBranchesReply() {
  const lines = ["📍 *Nuestras sedes en Zipaquirá:*", ""];
  for (const branch of BRANCHES) {
    lines.push(
      `🏠 *${branch.name}*`,
      branch.address,
      `🗺️ ${branch.mapsUrl}`,
      "",
    );
  }
  lines.pop();
  return lines.join("\n");
}

function buildOrderReply(appUrl) {
  return [
    "🛒 *¡Mira nuestro menú y haz tu pedido aquí!*",
    "",
    `👉 ${appUrl}`,
    "",
    "📲 Selecciona tus tacos favoritos, realiza tu pedido y nosotros nos encargamos de llevarlos hasta tu puerta.",
  ].join("\n");
}

function buildCoverageReply(appUrl) {
  return [
    "🛵 *Domicilios:* por el momento hacemos envíos únicamente dentro de Zipaquirá.",
    "",
    "Para conocer el valor del domicilio y hacer tu pedido, entra aquí:",
    `👉 ${appUrl}`,
  ].join("\n");
}

function buildTextReply(intent, { now, appUrl }) {
  switch (intent) {
    case "hours":
      return buildHoursReply(now);
    case "branches":
      return buildBranchesReply();
    case "order":
      return buildOrderReply(appUrl);
    case "coverage":
      return buildCoverageReply(appUrl);
    default:
      return "";
  }
}

/**
 * Arma la respuesta del chatbot según el texto o la opción elegida.
 * Devuelve `{ type: "text" | "list", intent, text, ... }`.
 * - Si el mensaje menciona "menú", "pedido", etc. se responde con el enlace a la app.
 * - Si es un saludo o no se reconoce, se muestra el menú de opciones.
 */
export function buildBotReply(rawText, options = {}) {
  const {
    replyId = "",
    now = new Date(),
    appUrl = DEFAULT_APP_URL,
  } = options;
  const normalized = normalizeText(rawText);
  const intents = detectIntents(normalized, replyId);

  if (intents.includes("human")) {
    return {
      type: "text",
      intent: "human",
      text: HUMAN_HANDOFF_REPLY,
    };
  }

  if (intents.length) {
    const text = intents
      .map((intent) => buildTextReply(intent, { now, appUrl }))
      .filter(Boolean)
      .join("\n\n");
    return {
      type: "text",
      intent: intents.join("+"),
      text: `${text}\n\n${BACK_TO_MENU_HINT}`,
    };
  }

  return {
    type: "text",
    intent: "menu",
    text: MENU_REPLY,
  };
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
      supabaseAutoVerify: Boolean(
        (env.SUPABASE_URL || env.VITE_SUPABASE_URL) &&
          (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY),
      ),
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

async function postWhatsAppMessage({
  body,
  phoneNumberId,
  token,
  graphVersion,
  fetchImpl,
}) {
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

  return postWhatsAppMessage({
    body,
    phoneNumberId,
    token,
    graphVersion,
    fetchImpl,
  });
}

/**
 * Envía un mensaje interactivo tipo lista (botones de opciones) por Cloud API.
 * Meta permite hasta 3 botones de respuesta rápida; para 4 o más opciones se
 * usa una lista desplegable.
 */
export async function sendWhatsAppList({
  to,
  body,
  buttonText,
  sections,
  headerText,
  footerText,
  phoneNumberId,
  token,
  graphVersion = "v21.0",
  replyToMessageId,
  fetchImpl = fetch,
}) {
  if (
    !to ||
    !body ||
    !buttonText ||
    !Array.isArray(sections) ||
    !sections.length ||
    !phoneNumberId ||
    !token
  ) {
    return { ok: false, error: "Faltan datos para enviar la lista." };
  }

  const interactive = {
    type: "list",
    body: { text: body },
    action: { button: buttonText, sections },
  };
  if (headerText) interactive.header = { type: "text", text: headerText };
  if (footerText) interactive.footer = { text: footerText };

  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "interactive",
    interactive,
  };
  if (replyToMessageId) {
    payload.context = { message_id: replyToMessageId };
  }

  return postWhatsAppMessage({
    body: payload,
    phoneNumberId,
    token,
    graphVersion,
    fetchImpl,
  });
}
