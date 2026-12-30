// Recuperación de contraseña con EmailJS como proveedor de correo.
//
// Supabase Auth genera el enlace y el código OTP de recuperación mediante la
// API de administración (generate_link, que NO envía correos ni consume el
// límite de correos de Supabase). Después EmailJS entrega el correo con el
// diseño de DomiTacos. El código se valida en el navegador con
// supabase.auth.verifyOtp({ type: "recovery" }) y la contraseña se cambia con
// updateUser; las llaves secretas viven solo en este backend.

export const DEFAULT_APP_URL = "https://domitacosapp.netlify.app";
export const DEFAULT_SUPPORT_EMAIL = "soporte@domitacos.co";
export const EMAILJS_SEND_URL = "https://api.emailjs.com/api/v1.0/email/send";

export class RecoveryServiceError extends Error {
  constructor(message, status = 502, detail = "") {
    super(message);
    this.name = "RecoveryServiceError";
    this.status = status;
    this.detail = detail;
  }
}

export function normalizeRecoveryEmail(value) {
  return String(value ?? "").trim().toLowerCase();
}

export function isValidRecoveryEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function readPasswordRecoveryConfig(env = {}) {
  const supabaseUrl = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const serviceKey = String(
    env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || "",
  ).trim();
  const serviceId = String(env.EMAILJS_SERVICE_ID || "").trim();
  const templateId = String(env.EMAILJS_TEMPLATE_ID || "").trim();
  const publicKey = String(env.EMAILJS_PUBLIC_KEY || "").trim();
  const privateKey = String(env.EMAILJS_PRIVATE_KEY || "").trim();
  const appUrl = String(env.PUBLIC_APP_URL || DEFAULT_APP_URL)
    .trim()
    .replace(/\/+$/, "");
  const supportEmail = String(
    env.RECOVERY_SUPPORT_EMAIL || env.VITE_SUPPORT_EMAIL || DEFAULT_SUPPORT_EMAIL,
  ).trim();
  const emailjsUrl = String(env.EMAILJS_API_URL || EMAILJS_SEND_URL).trim();
  const expiryMinutes = String(env.RECOVERY_CODE_EXPIRY_MINUTES || "60").trim();

  return {
    supabaseUrl,
    serviceKey,
    serviceId,
    templateId,
    publicKey,
    privateKey,
    appUrl,
    supportEmail,
    emailjsUrl,
    expiryMinutes,
    configured: Boolean(
      supabaseUrl &&
        serviceKey &&
        serviceId &&
        templateId &&
        publicKey &&
        privateKey,
    ),
  };
}

export function createRecoveryRateLimiter({ windowMs = 60_000, maxEntries = 500 } = {}) {
  const hits = new Map();
  return {
    check(key, now = Date.now()) {
      const previous = hits.get(key);
      if (previous !== undefined && now - previous < windowMs) return false;
      if (hits.size >= maxEntries) {
        for (const [entryKey, timestamp] of hits) {
          if (now - timestamp >= windowMs) hits.delete(entryKey);
        }
        if (hits.size >= maxEntries) {
          const oldest = hits.keys().next().value;
          if (oldest !== undefined) hits.delete(oldest);
        }
      }
      hits.set(key, now);
      return true;
    },
    reset() {
      hits.clear();
    },
  };
}

function readLinkFields(payload) {
  const properties =
    payload && typeof payload === "object" && payload.properties
      ? payload.properties
      : {};
  const actionLink = payload?.action_link || properties.action_link || "";
  const code =
    payload?.email_otp || properties.email_otp || "";
  return { actionLink: String(actionLink || ""), code: String(code || "") };
}

function readDisplayName(payload, email) {
  const metadata =
    payload?.user_metadata ||
    payload?.user?.user_metadata ||
    payload?.raw_user_meta_data ||
    {};
  const name =
    metadata.full_name ||
    metadata.name ||
    payload?.email?.split("@")[0] ||
    email.split("@")[0];
  return String(name || "amig@").trim() || "amig@";
}

function isUserNotFound(payload, fallbackMessage = "") {
  const code = String(
    payload?.error_code || payload?.code || payload?.error || "",
  ).toLowerCase();
  const message = String(
    payload?.msg || payload?.message || payload?.error_description || fallbackMessage,
  ).toLowerCase();
  return (
    code.includes("user_not_found") ||
    code.includes("not_found") ||
    /user not found|no user|not found/.test(message)
  );
}

/**
 * Genera un enlace y un código OTP de recuperación con la API de administración
 * de Supabase Auth. No envía ningún correo.
 */
export async function generateRecoveryLink({
  email,
  config,
  fetchImpl = fetch,
}) {
  const redirectTo = `${config.appUrl}/`;
  const response = await fetchImpl(
    `${config.supabaseUrl}/auth/v1/admin/generate_link?redirect_to=${encodeURIComponent(redirectTo)}`,
    {
      method: "POST",
      headers: {
        apikey: config.serviceKey,
        Authorization: `Bearer ${config.serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "recovery",
        email,
      }),
    },
  );

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 404 || isUserNotFound(payload)) {
      return { found: false };
    }
    const detail =
      payload?.msg ||
      payload?.message ||
      payload?.error_description ||
      `generate_link_${response.status}`;
    throw new RecoveryServiceError(
      "No pudimos generar el código de recuperación.",
      response.status,
      detail,
    );
  }

  const { actionLink, code } = readLinkFields(payload);
  if (!actionLink || !code) {
    throw new RecoveryServiceError(
      "Supabase no devolvió el código de recuperación.",
      502,
      "generate_link_incomplete",
    );
  }

  return {
    found: true,
    actionLink,
    code,
    toName: readDisplayName(payload, email),
  };
}

/** Envía el código y el enlace de recuperación a través de EmailJS. */
export async function sendRecoveryEmail({
  toEmail,
  toName,
  code,
  actionLink,
  config,
  fetchImpl = fetch,
}) {
  const response = await fetchImpl(config.emailjsUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      service_id: config.serviceId,
      template_id: config.templateId,
      user_id: config.publicKey,
      accessToken: config.privateKey,
      template_params: {
        to_email: toEmail,
        to_name: toName || toEmail.split("@")[0],
        subject: "🌮 Tu código para recuperar tu contraseña · DomiTacos",
        passcode: code,
        recovery_link: actionLink,
        expiry_minutes: config.expiryMinutes,
        app_url: config.appUrl,
        support_email: config.supportEmail,
      },
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new RecoveryServiceError(
      "No pudimos enviar el correo con el código. Inténtalo de nuevo en unos minutos.",
      502,
      `emailjs_${response.status}:${detail.slice(0, 180)}`,
    );
  }
}

export async function handlePasswordRecoveryRequest({
  email,
  env = {},
  fetchImpl = fetch,
  limiter = createRecoveryRateLimiter(),
  now = Date.now(),
  clientKey = "anon",
}) {
  const normalizedEmail = normalizeRecoveryEmail(email);
  if (!normalizedEmail || !isValidRecoveryEmail(normalizedEmail)) {
    return {
      status: 400,
      body: { ok: false, error: "Escribe un correo electrónico válido." },
    };
  }

  const config = readPasswordRecoveryConfig(env);
  if (!config.configured) {
    return {
      status: 200,
      body: {
        ok: false,
        fallback: true,
        code: "emailjs_not_configured",
      },
    };
  }

  if (!limiter.check(`${clientKey}|${normalizedEmail}`, now)) {
    return {
      status: 429,
      headers: { "Retry-After": "60" },
      body: {
        ok: false,
        error: "Espera un minuto antes de pedir otro código.",
        retryAfterSeconds: 60,
      },
    };
  }

  try {
    const recovery = await generateRecoveryLink({
      email: normalizedEmail,
      config,
      fetchImpl,
    });
    if (!recovery.found) {
      // No revelamos si la cuenta existe: el cliente muestra el mismo paso.
      return { status: 200, body: { ok: true, channel: "emailjs" } };
    }

    await sendRecoveryEmail({
      toEmail: normalizedEmail,
      toName: recovery.toName,
      code: recovery.code,
      actionLink: recovery.actionLink,
      config,
      fetchImpl,
    });

    return { status: 200, body: { ok: true, channel: "emailjs" } };
  } catch (error) {
    return {
      status: 502,
      body: {
        ok: false,
        error:
          "No pudimos enviar el código de recuperación. Inténtalo de nuevo en unos minutos.",
      },
      log:
        error instanceof RecoveryServiceError && error.detail
          ? `${error.message} (${error.detail})`
          : error instanceof Error
            ? error.message
            : String(error),
    };
  }
}
