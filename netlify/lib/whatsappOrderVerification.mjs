import { DEFAULT_APP_URL } from "./whatsapp.mjs";

export const WHATSAPP_SYSTEM_CONFIRMER_ID =
  "00000000-0000-0000-0000-000000000001";

const ORDER_CODE_PATTERN = /\bDT-\d+\b/i;

function digits(value) {
  return String(value ?? "").replace(/\D/g, "");
}

function sameColombianPhone(a, b) {
  const left = digits(a);
  const right = digits(b);
  if (left.length < 10 || right.length < 10) return false;
  return left.slice(-10) === right.slice(-10);
}

/**
 * Extrae el código de pedido (DT-123) del mensaje que envía el cliente.
 */
export function extractOrderCode(text) {
  const match = String(text ?? "").match(ORDER_CODE_PATTERN);
  return match ? match[0].toUpperCase() : "";
}

function readSupabaseConfig(env = {}) {
  const url = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const key = String(
    env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || "",
  ).trim();
  return { url, key };
}

/**
 * Verifica automáticamente un pedido cuando el cliente envía su resumen por
 * WhatsApp. Solo confirma si:
 *   · el mensaje trae un código DT-...
 *   · el remitente coincide con el teléfono registrado en el pedido
 *   · el pedido sigue pendiente, sin confirmar y dentro del tiempo límite.
 * Usa la service role key únicamente en el backend.
 */
export async function autoVerifyOrderFromWhatsApp({
  text,
  from,
  env = process.env,
  fetchImpl = fetch,
  now = Date.now(),
} = {}) {
  const code = extractOrderCode(text);
  if (!code) return { attempted: false };

  const { url, key } = readSupabaseConfig(env);
  if (!url || !key) {
    console.error(
      "WhatsApp verificación: faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.",
    );
    return { attempted: true, code, status: "not_configured" };
  }

  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
  const ordersUrl = `${url}/rest/v1/orders`;

  try {
    const lookup = await fetchImpl(
      `${ordersUrl}?code=eq.${encodeURIComponent(code)}&select=id,code,phone,status,whatsapp_confirmed_at,whatsapp_confirmed_by,confirmation_expires_at&limit=1`,
      { headers },
    );
    if (!lookup.ok) throw new Error(`Supabase respondió ${lookup.status}`);
    const rows = await lookup.json();
    const order = Array.isArray(rows) ? rows[0] : rows;

    if (!order?.id) {
      return { attempted: true, code, status: "not_found" };
    }
    const orderCode = String(order.code ?? code);

    if (!sameColombianPhone(order.phone, from)) {
      return { attempted: true, code, status: "phone_mismatch", orderCode };
    }

    if (order.whatsapp_confirmed_by && order.whatsapp_confirmed_at) {
      return {
        attempted: true,
        code,
        status: "already_confirmed",
        orderCode,
        confirmedAt: order.whatsapp_confirmed_at,
      };
    }

    const expiresAt = order.confirmation_expires_at
      ? Date.parse(order.confirmation_expires_at)
      : null;
    if (expiresAt !== null && Number.isFinite(expiresAt) && expiresAt <= now) {
      return { attempted: true, code, status: "expired", orderCode };
    }

    if (order.status !== "pending") {
      return { attempted: true, code, status: "not_pending", orderCode };
    }

    const confirmedAt = new Date(now).toISOString();
    const patch = await fetchImpl(
      `${ordersUrl}?id=eq.${encodeURIComponent(order.id)}&whatsapp_confirmed_by=is.null&status=eq.pending`,
      {
        method: "PATCH",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify({
          whatsapp_confirmed_at: confirmedAt,
          whatsapp_confirmed_by: WHATSAPP_SYSTEM_CONFIRMER_ID,
        }),
      },
    );
    if (!patch.ok) throw new Error(`Supabase respondió ${patch.status}`);
    const updatedRows = await patch.json();
    const updated = Array.isArray(updatedRows) ? updatedRows[0] : updatedRows;

    if (!updated?.id) {
      return {
        attempted: true,
        code,
        status: "already_confirmed",
        orderCode,
        confirmedAt: order.whatsapp_confirmed_at,
      };
    }

    return {
      attempted: true,
      code,
      status: "confirmed",
      orderCode,
      confirmedAt: updated.whatsapp_confirmed_at ?? confirmedAt,
    };
  } catch (error) {
    console.error(
      "WhatsApp verificación: error confirmando pedido automáticamente",
      error,
    );
    return { attempted: true, code, status: "error" };
  }
}

/**
 * Mensaje de respuesta que recibe el cliente por WhatsApp tras intentar
 * verificar su pedido.
 */
export function buildOrderVerificationReply(
  result,
  { appUrl = DEFAULT_APP_URL } = {},
) {
  const code = result?.orderCode || result?.code || "";
  switch (result?.status) {
    case "confirmed":
      return [
        `✅ ¡Listo! Tu pedido *${code}* quedó verificado por WhatsApp y ya pasó a cocina.`,
        "",
        "Gracias por tu compra. Te avisaremos cuando esté en camino. 🌮",
      ].join("\n");
    case "already_confirmed":
      return `✅ Tu pedido *${code}* ya estaba verificado por WhatsApp. ¡Gracias!`;
    case "expired":
      return [
        `⌛ El tiempo para confirmar el pedido *${code}* expiró.`,
        "",
        `Vuelve a realizar tu pedido aquí: ${appUrl}`,
      ].join("\n");
    case "phone_mismatch":
      return [
        `⚠️ No pudimos verificar el pedido *${code}* porque este WhatsApp no coincide con el número registrado en el pedido.`,
        "",
        "Escríbenos desde el mismo número con el que hiciste el pedido o escribe *opciones* para más ayuda.",
      ].join("\n");
    case "not_found":
      return [
        `⚠️ No encontramos el pedido *${code}*.`,
        "",
        "Revisa que el código esté completo o escribe *opciones* para más ayuda.",
      ].join("\n");
    case "not_pending":
      return `⚠️ El pedido *${code}* ya no está pendiente de verificación. Escribe *opciones* para más ayuda.`;
    case "error":
    case "not_configured":
      return "⚠️ No pudimos verificar tu pedido automáticamente en este momento. En breve te atenderemos; también puedes escribir *opciones*.";
    default:
      return "";
  }
}
