import { describe, expect, it, vi } from "vitest";
import {
  createRecoveryRateLimiter,
  generateRecoveryLink,
  handlePasswordRecoveryRequest,
  isValidRecoveryEmail,
  normalizeRecoveryEmail,
  readPasswordRecoveryConfig,
  sendRecoveryEmail,
} from "./passwordRecovery.mjs";

const env = {
  SUPABASE_URL: "https://proyecto.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-secreta",
  EMAILJS_SERVICE_ID: "service_tacos",
  EMAILJS_TEMPLATE_ID: "template_recuperacion",
  EMAILJS_PUBLIC_KEY: "public_key",
  EMAILJS_PRIVATE_KEY: "private_key",
  PUBLIC_APP_URL: "https://domitacosapp.netlify.app",
  VITE_SUPPORT_EMAIL: "soporte@domitacos.co",
};

const config = readPasswordRecoveryConfig(env);

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("passwordRecovery config", () => {
  it("normaliza y valida correos", () => {
    expect(normalizeRecoveryEmail("  Cliente@DomiTacos.co ")).toBe(
      "cliente@domitacos.co",
    );
    expect(isValidRecoveryEmail("cliente@domitacos.co")).toBe(true);
    expect(isValidRecoveryEmail("correo-invalido")).toBe(false);
    expect(isValidRecoveryEmail("")).toBe(false);
  });

  it("detecta cuando faltan credenciales de EmailJS o Supabase", () => {
    expect(config.configured).toBe(true);
    expect(
      readPasswordRecoveryConfig({ ...env, EMAILJS_PRIVATE_KEY: "" }).configured,
    ).toBe(false);
    expect(
      readPasswordRecoveryConfig({ ...env, SUPABASE_SERVICE_ROLE_KEY: "" })
        .configured,
    ).toBe(false);
  });
});

describe("generateRecoveryLink", () => {
  it("pide a Supabase el enlace y el OTP de recuperación", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({
        action_link:
          "https://proyecto.supabase.co/auth/v1/verify?token=hash&type=recovery&redirect_to=https://domitacosapp.netlify.app/",
        email_otp: "482913",
        redirect_to: "https://domitacosapp.netlify.app/",
        verification_type: "recovery",
        user_metadata: { full_name: "Camila Restrepo" },
      }),
    );

    const result = await generateRecoveryLink({
      email: "camila@domitacos.co",
      config,
      fetchImpl,
    });

    expect(result).toEqual({
      found: true,
      code: "482913",
      actionLink:
        "https://proyecto.supabase.co/auth/v1/verify?token=hash&type=recovery&redirect_to=https://domitacosapp.netlify.app/",
      toName: "Camila Restrepo",
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://proyecto.supabase.co/auth/v1/admin/generate_link?redirect_to=https%3A%2F%2Fdomitacosapp.netlify.app%2F",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          apikey: "service-role-secreta",
          Authorization: "Bearer service-role-secreta",
        }),
        body: JSON.stringify({
          type: "recovery",
          email: "camila@domitacos.co",
        }),
      }),
    );
  });

  it("devuelve found false cuando el usuario no existe", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse(
        { code: 404, error_code: "user_not_found", msg: "User not found" },
        404,
      ),
    );
    await expect(
      generateRecoveryLink({
        email: "nadie@domitacos.co",
        config,
        fetchImpl,
      }),
    ).resolves.toEqual({ found: false });
  });
});

describe("sendRecoveryEmail", () => {
  it("envía el código y el enlace por EmailJS con la llave privada", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("OK", { status: 200 }));

    await sendRecoveryEmail({
      toEmail: "camila@domitacos.co",
      toName: "Camila Restrepo",
      code: "482913",
      actionLink: "https://proyecto.supabase.co/auth/v1/verify?token=hash",
      config,
      fetchImpl,
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.emailjs.com/api/v1.0/email/send",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      }),
    );
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body).toMatchObject({
      service_id: "service_tacos",
      template_id: "template_recuperacion",
      user_id: "public_key",
      accessToken: "private_key",
      template_params: expect.objectContaining({
        to_email: "camila@domitacos.co",
        to_name: "Camila Restrepo",
        passcode: "482913",
        recovery_link: "https://proyecto.supabase.co/auth/v1/verify?token=hash",
        support_email: "soporte@domitacos.co",
        app_url: "https://domitacosapp.netlify.app",
      }),
    });
    expect(body.template_params.subject).toContain("DomiTacos");
  });
});

describe("handlePasswordRecoveryRequest", () => {
  it("rechaza correos inválidos sin llamar a ningún servicio", async () => {
    const fetchImpl = vi.fn();
    const result = await handlePasswordRecoveryRequest({
      email: "no-es-correo",
      env,
      fetchImpl,
    });
    expect(result.status).toBe(400);
    expect(result.body.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("pide al cliente usar el respaldo de Supabase si EmailJS no está configurado", async () => {
    const fetchImpl = vi.fn();
    const result = await handlePasswordRecoveryRequest({
      email: "camila@domitacos.co",
      env: { ...env, EMAILJS_TEMPLATE_ID: "" },
      fetchImpl,
    });
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ ok: false, fallback: true });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("genera el código y lo envía por EmailJS", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          action_link: "https://proyecto.supabase.co/auth/v1/verify?token=hash",
          email_otp: "754321",
          user_metadata: { full_name: "Camila Restrepo" },
        }),
      )
      .mockResolvedValueOnce(new Response("OK", { status: 200 }));

    const result = await handlePasswordRecoveryRequest({
      email: " Camila@DomiTacos.co ",
      env,
      fetchImpl,
      limiter: createRecoveryRateLimiter(),
    });

    expect(result).toEqual({
      status: 200,
      body: { ok: true, channel: "emailjs" },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const sent = JSON.parse(fetchImpl.mock.calls[1][1].body);
    expect(sent.template_params.to_email).toBe("camila@domitacos.co");
    expect(sent.template_params.passcode).toBe("754321");
  });

  it("no revela si el correo no tiene cuenta", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ msg: "User not found" }, 404));
    const result = await handlePasswordRecoveryRequest({
      email: "nadie@domitacos.co",
      env,
      fetchImpl,
      limiter: createRecoveryRateLimiter(),
    });
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ ok: true, channel: "emailjs" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("limita los reenvíos seguidos para el mismo correo", async () => {
    const limiter = createRecoveryRateLimiter({ windowMs: 60_000 });
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(jsonResponse({ msg: "User not found" }, 404));

    await handlePasswordRecoveryRequest({
      email: "camila@domitacos.co",
      env,
      fetchImpl,
      limiter,
      now: 1_000,
    });
    const second = await handlePasswordRecoveryRequest({
      email: "camila@domitacos.co",
      env,
      fetchImpl,
      limiter,
      now: 10_000,
    });

    expect(second.status).toBe(429);
    expect(second.headers).toEqual({ "Retry-After": "60" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("devuelve un error claro si EmailJS falla", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          action_link: "https://proyecto.supabase.co/auth/v1/verify?token=hash",
          email_otp: "754321",
        }),
      )
      .mockResolvedValueOnce(new Response("The recipients address is corrupted", { status: 422 }));

    const result = await handlePasswordRecoveryRequest({
      email: "camila@domitacos.co",
      env,
      fetchImpl,
      limiter: createRecoveryRateLimiter(),
    });

    expect(result.status).toBe(502);
    expect(result.body.ok).toBe(false);
    expect(result.body.error).toMatch(/No pudimos enviar el código/);
    expect(result.log).toMatch(/emailjs_422/);
  });
});
