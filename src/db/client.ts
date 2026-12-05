import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type DataMode = "local" | "supabase";

const url = import.meta.env.VITE_SUPABASE_URL?.trim() ?? "";
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
const requested = import.meta.env.VITE_DATA_MODE === "supabase";

/**
 * Si alguien pide `supabase` pero faltan las variables, la app sigue en local
 * en vez de romperse. El aviso queda en la consola para el desarrollador.
 */
export const dataMode: DataMode =
  requested && url.length > 0 && key.length > 0 ? "supabase" : "local";

if (requested && dataMode === "local") {
  console.warn(
    "[DomiTacos] VITE_DATA_MODE=supabase pero faltan VITE_SUPABASE_URL o " +
      "VITE_SUPABASE_PUBLISHABLE_KEY. Se usará localStorage.",
  );
}

export const supabase: SupabaseClient | null =
  dataMode === "supabase"
    ? createClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error("Supabase no está configurado (VITE_DATA_MODE=local).");
  }
  return supabase;
}
