import {
  DEFAULT_VERIFY_TOKEN,
  buildBotReply,
  diagnoseWhatsApp,
  extractIncomingMessages,
  isValidMetaSignature,
  sendWhatsAppText,
  tokensMatch,
  verifyWebhookChallenge,
} from "../lib/whatsapp.mjs";

const textResponse = (body, status = 200, headers = {}) =>
  new Response(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", ...headers },
  });

export default async (request) => {
  if (request.method === "GET") {
    const url = new URL(request.url);
    const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN || DEFAULT_VERIFY_TOKEN;

    if (url.searchParams.has("diagnostico")) {
      if (!tokensMatch(url.searchParams.get("diagnostico"), expectedToken)) {
        return textResponse("Forbidden", 403);
      }
      const report = await diagnoseWhatsApp({ env: process.env });
      return new Response(JSON.stringify(report, null, 2), {
        status: 200,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    const result = verifyWebhookChallenge({
      mode: url.searchParams.get("hub.mode"),
      token: url.searchParams.get("hub.verify_token"),
      challenge: url.searchParams.get("hub.challenge"),
      expectedToken,
    });
    return textResponse(result.body, result.status);
  }

  if (request.method === "POST") {
    const appSecret = process.env.WHATSAPP_APP_SECRET;
    if (!appSecret) {
      console.error("WhatsApp webhook: falta WHATSAPP_APP_SECRET.");
      return textResponse("Configuración incompleta: falta WHATSAPP_APP_SECRET.", 500);
    }

    const rawBody = await request.text();
    const signature = request.headers.get("x-hub-signature-256");
    if (!isValidMetaSignature(rawBody, signature, appSecret)) {
      return textResponse("Invalid signature", 401);
    }

    let payload;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return textResponse("Invalid JSON", 400);
    }

    const messages = extractIncomingMessages(payload);
    const token = process.env.WHATSAPP_TOKEN;
    const fallbackPhoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const graphVersion = process.env.WHATSAPP_GRAPH_VERSION || "v21.0";
    const appUrl = process.env.PUBLIC_APP_URL || "https://domitacosapp.netlify.app";

    if (!token || !fallbackPhoneNumberId) {
      console.error(
        "WhatsApp webhook: faltan WHATSAPP_TOKEN o WHATSAPP_PHONE_NUMBER_ID; no se envían respuestas.",
      );
      return textResponse("EVENT_RECEIVED");
    }

    await Promise.allSettled(
      messages.map(async (message) => {
        if (!message.from) return;
        const reply = buildBotReply(message.text, { appUrl });
        const result = await sendWhatsAppText({
          to: message.from,
          text: reply,
          phoneNumberId: message.phoneNumberId || fallbackPhoneNumberId,
          token,
          graphVersion,
          replyToMessageId: message.messageId,
        });
        if (!result.ok) {
          console.error("WhatsApp webhook: error enviando respuesta", result);
        }
      }),
    );

    return textResponse("EVENT_RECEIVED");
  }

  return textResponse("Method Not Allowed", 405, { Allow: "GET, POST" });
};
