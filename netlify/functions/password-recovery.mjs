import {
  createRecoveryRateLimiter,
  handlePasswordRecoveryRequest,
} from "../lib/passwordRecovery.mjs";

const limiter = createRecoveryRateLimiter({ windowMs: 60_000 });

const jsonResponse = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });

const clientKeyFrom = (request) => {
  const forwarded = request.headers.get("x-forwarded-for") || "";
  return (
    request.headers.get("x-nf-client-connection-ip") ||
    forwarded.split(",")[0]?.trim() ||
    "anon"
  );
};

export default async (request) => {
  if (request.method !== "POST") {
    return jsonResponse(
      { ok: false, error: "Método no permitido." },
      405,
      { Allow: "POST" },
    );
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse(
      { ok: false, error: "La solicitud no es válida." },
      400,
    );
  }

  const result = await handlePasswordRecoveryRequest({
    email: payload?.email,
    env: process.env,
    fetchImpl: fetch,
    limiter,
    clientKey: clientKeyFrom(request),
  });

  if (result.log) {
    console.error("[password-recovery]", result.log);
  }

  return jsonResponse(result.body, result.status, result.headers);
};
