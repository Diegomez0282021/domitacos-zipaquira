const memoryHandoffs = new Map();

function readSupabaseConfig(env = {}) {
  const url = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").replace(
    /\/+$/,
    "",
  );
  const key =
    env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || "";
  return { url, key, canPersist: Boolean(url && key) };
}

/**
 * Guarda en pausa las conversaciones derivadas a un humano.
 * Usa Supabase (tabla public.whatsapp_handoffs) cuando hay credenciales de
 * servidor; si no, mantiene la pausa en memoria mientras dure la instancia.
 */
export function createHandoffStore({
  env = process.env,
  fetchImpl = fetch,
  now = () => Date.now(),
} = {}) {
  const { url, key, canPersist } = readSupabaseConfig(env);
  const tableUrl = canPersist ? `${url}/rest/v1/whatsapp_handoffs` : "";
  const headers = canPersist
    ? {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      }
    : {};

  async function isPaused(phone) {
    if (!phone) return false;
    const nowMs = now();

    if (canPersist) {
      try {
        const response = await fetchImpl(
          `${tableUrl}?phone=eq.${encodeURIComponent(phone)}&select=handoff_until&limit=1`,
          { headers },
        );
        if (response.ok) {
          const rows = await response.json();
          const until = Date.parse(rows?.[0]?.handoff_until ?? "");
          if (Number.isFinite(until)) return until > nowMs;
        }
      } catch (error) {
        console.error("WhatsApp handoff: no se pudo consultar Supabase", error);
      }
    }

    const until = memoryHandoffs.get(phone) ?? 0;
    if (until <= nowMs) {
      memoryHandoffs.delete(phone);
      return false;
    }
    return true;
  }

  async function pause(phone, minutes = 30) {
    if (!phone) return 0;
    const nowMs = now();
    const duration = Number(minutes);
    const safeMinutes =
      Number.isFinite(duration) && duration > 0 ? duration : 30;
    const untilMs = nowMs + safeMinutes * 60_000;
    memoryHandoffs.set(phone, untilMs);

    if (canPersist) {
      try {
        const response = await fetchImpl(
          `${tableUrl}?on_conflict=phone`,
          {
            method: "POST",
            headers: {
              ...headers,
              Prefer: "resolution=merge-duplicates",
            },
            body: JSON.stringify({
              phone,
              handoff_until: new Date(untilMs).toISOString(),
              updated_at: new Date(nowMs).toISOString(),
            }),
          },
        );
        if (!response.ok) {
          console.error(
            "WhatsApp handoff: Supabase rechazó la pausa",
            response.status,
          );
        }
      } catch (error) {
        console.error("WhatsApp handoff: no se pudo guardar la pausa", error);
      }
    }

    return untilMs;
  }

  async function resume(phone) {
    if (!phone) return;
    memoryHandoffs.delete(phone);

    if (canPersist) {
      try {
        await fetchImpl(
          `${tableUrl}?phone=eq.${encodeURIComponent(phone)}`,
          { method: "DELETE", headers },
        );
      } catch (error) {
        console.error("WhatsApp handoff: no se pudo quitar la pausa", error);
      }
    }
  }

  return { isPaused, pause, resume };
}
