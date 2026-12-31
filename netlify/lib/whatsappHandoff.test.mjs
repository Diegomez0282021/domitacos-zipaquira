import { describe, expect, it, vi } from "vitest";
import { createHandoffStore } from "./whatsappHandoff.mjs";

describe("createHandoffStore", () => {
  it("pausa y reanuda en memoria cuando no hay Supabase configurado", async () => {
    let nowMs = Date.parse("2026-12-31T17:00:00Z");
    const store = createHandoffStore({ env: {}, now: () => nowMs });
    const phone = "573001110001";

    expect(await store.isPaused(phone)).toBe(false);
    await store.pause(phone, 30);
    expect(await store.isPaused(phone)).toBe(true);

    nowMs += 31 * 60_000;
    expect(await store.isPaused(phone)).toBe(false);

    await store.pause(phone, 30);
    await store.resume(phone);
    expect(await store.isPaused(phone)).toBe(false);
  });

  it("persiste la pausa en Supabase cuando hay credenciales de servidor", async () => {
    const nowMs = Date.parse("2026-12-31T17:00:00Z");
    let saved = null;
    const fetchImpl = vi.fn(async (url, init = {}) => {
      if (init.method === "POST") {
        saved = JSON.parse(init.body);
        return { ok: true, json: async () => ({}) };
      }
      if (init.method === "DELETE") {
        saved = null;
        return { ok: true, json: async () => ({}) };
      }
      return {
        ok: true,
        json: async () => (saved ? [saved] : []),
      };
    });
    const store = createHandoffStore({
      env: {
        SUPABASE_URL: "https://proyecto.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "service-role-secreta",
      },
      fetchImpl,
      now: () => nowMs,
    });
    const phone = "573001110002";

    await store.pause(phone, 20);
    expect(saved).toMatchObject({
      phone,
      handoff_until: "2026-12-31T17:20:00.000Z",
    });
    const postCall = fetchImpl.mock.calls.find(
      ([, init]) => init?.method === "POST",
    );
    expect(postCall[0]).toBe(
      "https://proyecto.supabase.co/rest/v1/whatsapp_handoffs?on_conflict=phone",
    );
    expect(postCall[1].headers.Authorization).toBe(
      "Bearer service-role-secreta",
    );

    expect(await store.isPaused(phone)).toBe(true);
    await store.resume(phone);
    expect(await store.isPaused(phone)).toBe(false);
  });

  it("sigue pausando en memoria si Supabase responde con error", async () => {
    const nowMs = Date.parse("2026-12-31T17:00:00Z");
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    const store = createHandoffStore({
      env: {
        SUPABASE_URL: "https://proyecto.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "service-role-secreta",
      },
      fetchImpl,
      now: () => nowMs,
    });
    const phone = "573001110003";

    await store.pause(phone, 30);
    expect(await store.isPaused(phone)).toBe(true);
  });
});
