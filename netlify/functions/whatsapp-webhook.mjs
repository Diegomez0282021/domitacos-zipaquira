import {
  DEFAULT_APP_URL,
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
} from "../lib/whatsapp.mjs";
import { createHandoffStore } from "../lib/whatsappHandoff.mjs";
import {
  autoVerifyOrderFromWhatsApp,
  buildOrderVerificationReply,
} from "../lib/whatsappOrderVerification.mjs";

const textResponse = (body, status = 200, headers = {}) =>
  new Response(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", ...headers },
  });

function readHandoffMinutes(env) {
  const minutes = Number(env.WHATSAPP_HANDOFF_MINUTES);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : 30;
}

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
    const appUrl = process.env.PUBLIC_APP_URL || DEFAULT_APP_URL;
    const handoffMinutes = readHandoffMinutes(process.env);
    const handoffStore = createHandoffStore({ env: process.env });

    if (!token || !fallbackPhoneNumberId) {
      console.error(
        "WhatsApp webhook: faltan WHATSAPP_TOKEN o WHATSAPP_PHONE_NUMBER_ID; no se envían respuestas.",
      );
      return textResponse("EVENT_RECEIVED");
    }

    await Promise.allSettled(
      messages.map(async (message) => {
        if (!message.from) return;

        const target = {
          to: message.from,
          phoneNumberId: message.phoneNumberId || fallbackPhoneNumberId,
          token,
          graphVersion,
          replyToMessageId: message.messageId,
        };

        // Los mensajes con un código de pedido se verifican automáticamente
        // aunque el chat esté en pausa por atención humana.
        const verification = await autoVerifyOrderFromWhatsApp({
          text: message.text,
          from: message.from,
          env: process.env,
        });
        if (verification.attempted) {
          const verificationReply = buildOrderVerificationReply(verification, {
            appUrl,
          });
          if (verificationReply) {
            const sent = await sendWhatsAppText({
              ...target,
              text: verificationReply,
            });
            if (!sent.ok) {
              console.error(
                "WhatsApp webhook: error enviando confirmación de pedido",
                sent,
              );
            }
            return;
          }
        }

        const pausedForHuman = await handoffStore.isPaused(message.from);
        if (pausedForHuman) {
          if (!isResumeCommand(message.text)) return;
          await handoffStore.resume(message.from);
        }

        const reply = buildBotReply(message.text, {
          replyId: message.replyId,
          appUrl,
        });

        if (reply.intent === "human") {
          await handoffStore.pause(message.from, handoffMinutes);
        }

        let result;
        if (reply.type === "list") {
          result = await sendWhatsAppList({
            ...target,
            body: reply.text,
            buttonText: reply.buttonText,
            sections: reply.sections,
          });
          if (!result.ok) {
            result = await sendWhatsAppText({
              ...target,
              text: reply.fallbackText,
            });
          }
        } else {
          result = await sendWhatsAppText({
            ...target,
            text: reply.text,
          });
        }

        if (!result.ok) {
          console.error("WhatsApp webhook: error enviando respuesta", result);
        }
      }),
    );

    return textResponse("EVENT_RECEIVED");
  }

  return textResponse("Method Not Allowed", 405, { Allow: "GET, POST" });
};
