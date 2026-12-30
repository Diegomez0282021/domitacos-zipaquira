import { describe, expect, it, vi } from "vitest";
import {
  isValidRecoveryCode,
  normalizeRecoveryCode,
  recoveryEndpointUrl,
  requestEmailJsRecoveryCode,
} from "./passwordRecovery";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("passwordRecovery helpers", () => {
  it("normaliza el código a 6 dígitos", () => {
    expect(normalizeRecoveryCode(" 12-34 56abc9 ")).toBe("123456");
    expect(normalizeRecoveryCode("12")).toBe("12");
    expect(isValidRecoveryCode("123456")).toBe(true);
    expect(isValidRecoveryCode("12345")).toBe(false);
    expect(isValidRecoveryCode("12a456")).toBe(false);
  });

  it("construye la URL del backend sin doble diagonal", () => {
    expect(recoveryEndpointUrl("https://domitacosapp.netlify.app/")).toBe(
      "https://domitacosapp.netlify.app/api/password-recovery",
    );
  });

  it("usa el flujo de código cuando EmailJS respondió bien", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(jsonResponse({ ok: true, channel: "emailjs" }));
    await expect(
      requestEmailJsRecoveryCode("camila@domitacos.co", fetchImpl, "/api/password-recovery"),
    ).resolves.toBe("code");
    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/password-recovery",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ email: "camila@domitacos.co" }),
      }),
    );
  });

  it("cae al flujo de enlace cuando EmailJS no está configurado", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({ ok: false, fallback: true, code: "emailjs_not_configured" }),
    );
    await expect(
      requestEmailJsRecoveryCode("camila@domitacos.co", fetchImpl, "/api/password-recovery"),
    ).resolves.toBe("link");
  });

  it("cae al flujo de enlace en desarrollo local (respuesta HTML o red caída)", async () => {
    const htmlFetch = vi
      .fn()
      .mockResolvedValue(new Response("<!doctype html>", {
        status: 200,
        headers: { "Content-Type": "text/html" },
      }));
    await expect(
      requestEmailJsRecoveryCode("camila@domitacos.co", htmlFetch, "/api/password-recovery"),
    ).resolves.toBe("link");

    const failingFetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(
      requestEmailJsRecoveryCode("camila@domitacos.co", failingFetch, "/api/password-recovery"),
    ).resolves.toBe("link");
  });

  it("propaga el mensaje de error del backend", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse(
        { ok: false, error: "Espera un minuto antes de pedir otro código." },
        429,
      ),
    );
    await expect(
      requestEmailJsRecoveryCode("camila@domitacos.co", fetchImpl, "/api/password-recovery"),
    ).rejects.toThrow("Espera un minuto antes de pedir otro código.");
  });
});
