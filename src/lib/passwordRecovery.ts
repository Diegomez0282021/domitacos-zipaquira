export type PasswordRecoveryDelivery = "code" | "link";

export interface PasswordRecoveryEndpointResponse {
  ok?: boolean;
  channel?: string;
  fallback?: boolean;
  error?: string;
}

export function normalizeRecoveryCode(value: string): string {
  return String(value ?? "")
    .replace(/\D/g, "")
    .slice(0, 6);
}

export function isValidRecoveryCode(value: string): boolean {
  return /^\d{6}$/.test(String(value ?? "").trim());
}

export function recoveryEndpointUrl(origin: string): string {
  return `${origin.replace(/\/+$/, "")}/api/password-recovery`;
}

/**
 * Pide el código de recuperación al backend (Supabase Admin + EmailJS).
 * Devuelve "code" cuando EmailJS envió el código o "link" cuando se debe usar
 * el respaldo actual de Supabase Auth (por ejemplo, en desarrollo local o si
 * EmailJS todavía no está configurado).
 */
export async function requestEmailJsRecoveryCode(
  email: string,
  fetchImpl: typeof fetch = fetch,
  endpoint: string = recoveryEndpointUrl(window.location.origin),
): Promise<PasswordRecoveryDelivery> {
  let response: Response;
  try {
    response = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ email }),
    });
  } catch {
    return "link";
  }

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    // Vite en desarrollo o un hosting sin la función devuelven el index.html.
    return "link";
  }

  let data: PasswordRecoveryEndpointResponse;
  try {
    data = (await response.json()) as PasswordRecoveryEndpointResponse;
  } catch {
    return "link";
  }

  if (!response.ok) {
    throw new Error(
      data.error ||
        "No pudimos enviar el código de recuperación. Inténtalo de nuevo en unos minutos.",
    );
  }
  if (data.ok && data.channel === "emailjs") return "code";
  if (data.fallback) return "link";
  throw new Error(
    data.error ||
      "No pudimos enviar el código de recuperación. Inténtalo de nuevo en unos minutos.",
  );
}
