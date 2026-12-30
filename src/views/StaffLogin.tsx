import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LockKeyhole,
  LogOut,
  Mail,
  MailCheck,
  UserRound,
} from "lucide-react";
import { Brand, useToast } from "../components/UI";
import { FormError } from "../components/FormError";
import { initials } from "../lib";
import {
  isValidRecoveryCode,
  normalizeRecoveryCode,
} from "../lib/passwordRecovery";
import { SUPPORT_EMAIL } from "../data";
import { useApp } from "../store";

const isRateLimitError = (message?: string) =>
  /rate limit|límite de .*correos|espera un minuto|too many/i.test(message ?? "");

/**
 * Pantalla única de acceso para clientes y equipo.
 *
 * El diseño es el mismo que el de la versión desplegada (panel de marca +
 * tarjeta de acceso), pero el texto es neutral: no revela roles, áreas internas
 * ni que el negocio use la app para operación. La credencial decide el panel.
 */
export default function StaffLogin({
  overlay = false,
  onClose,
}: {
  overlay?: boolean;
  onClose?: () => void;
}) {
  const {
    authenticate,
    signUpCustomer,
    requestPasswordReset,
    completePasswordResetWithCode,
    signOutCustomer,
    customerSession,
    setRole,
  } = useApp();
  const { notify } = useToast();
  const [mode, setMode] = useState<"login" | "signup" | "recover">("login");
  const [recoveryStep, setRecoveryStep] = useState<"email" | "code">("email");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmation, setConfirmation] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const close = () => {
    if (onClose) onClose();
    else setRole("client");
  };

  const resetFeedback = () => {
    setError("");
    setNotice("");
    setConfirmation(false);
    setRateLimited(false);
    setRecoveryStep("email");
    setRecoveryCode("");
    setNewPassword("");
    setConfirmPassword("");
    setShowNewPassword(false);
  };

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = await authenticate(email, password);
      if (!result.ok) {
        setError(result.error ?? "No pudimos iniciar sesión.");
        if (isRateLimitError(result.error)) {
          setRateLimited(true);
          setCooldown(120);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = await signUpCustomer(fullName, email, password);
      if (!result.ok) {
        setError(result.error ?? "No pudimos crear la cuenta.");
        if (isRateLimitError(result.error)) {
          setRateLimited(true);
          setCooldown(120);
        }
        return;
      }
      if (result.needsConfirmation) {
        setConfirmation(true);
        return;
      }
      if (onClose) onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleRecover = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || cooldown > 0) return;
    setError("");
    setNotice("");
    setRateLimited(false);
    setBusy(true);
    try {
      const result = await requestPasswordReset(email);
      if (!result.ok) {
        setError(result.error ?? "No pudimos enviar el código.");
        if (isRateLimitError(result.error)) {
          setRateLimited(true);
          setCooldown(120);
        }
        return;
      }
      if (result.recoveryFlow === "code") {
        setRecoveryStep("code");
        setRecoveryCode("");
        setNewPassword("");
        setConfirmPassword("");
        setShowNewPassword(false);
        setNotice("");
      } else {
        setRecoveryStep("email");
        setNotice(
          "Si el correo existe, recibirás un enlace para restablecer tu contraseña.",
        );
      }
      setCooldown(60);
    } finally {
      setBusy(false);
    }
  };

  const handleResendRecoveryCode = async () => {
    if (busy || cooldown > 0) return;
    setError("");
    setRateLimited(false);
    setBusy(true);
    try {
      const result = await requestPasswordReset(email);
      if (!result.ok) {
        setError(result.error ?? "No pudimos reenviar el código.");
        if (isRateLimitError(result.error)) {
          setRateLimited(true);
          setCooldown(120);
        }
        return;
      }
      if (result.recoveryFlow === "code") {
        setNotice("Te enviamos un nuevo código. Usa el más reciente.");
        setRecoveryCode("");
      } else {
        setNotice(
          "Si el correo existe, recibirás un enlace para restablecer tu contraseña.",
        );
      }
      setCooldown(60);
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteRecovery = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    setRateLimited(false);
    const code = normalizeRecoveryCode(recoveryCode);
    if (!isValidRecoveryCode(code)) {
      setError("Escribe el código de 6 dígitos que llegó a tu correo.");
      return;
    }
    if (newPassword.length < 6) {
      setError("La nueva contraseña debe tener al menos 6 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setBusy(true);
    try {
      const result = await completePasswordResetWithCode(
        email.trim(),
        code,
        newPassword,
      );
      if (!result.ok) {
        setError(result.error ?? "No pudimos cambiar la contraseña.");
        return;
      }
      setMode("login");
      setRecoveryStep("email");
      setPassword("");
      setShowPassword(false);
      setRecoveryCode("");
      setNewPassword("");
      setConfirmPassword("");
      setShowNewPassword(false);
      setCooldown(0);
      setNotice(
        "Contraseña actualizada. Ya puedes iniciar sesión con tu nueva contraseña.",
      );
      notify("Contraseña actualizada. Inicia sesión con tu nueva contraseña.", "info");
    } finally {
      setBusy(false);
    }
  };

  const title =
    mode === "recover"
      ? recoveryStep === "code"
        ? "Revisa tu correo"
        : "Recuperar contraseña"
      : mode === "signup"
        ? "Crea tu cuenta"
        : "Ingresa a tu cuenta";
  const inRecoveryCodeStep = mode === "recover" && recoveryStep === "code";

  return (
    <main className={`staff-login ${overlay ? "staff-login--overlay" : ""}`}>
      <section className="staff-login__intro">
        <Brand tone="dark" />
        <div className="staff-login__pitch">
          <span className="eyebrow">Tu cuenta</span>
          <h1>Tu antojo, en una sola pantalla.</h1>
          <p>
            Pide a domicilio, sigue tu pedido y guarda tus datos de entrega. Todo
            desde tu cuenta.
          </p>
        </div>
        <ul className="staff-login__points">
          <li>Pide en minutos</li>
          <li>Sigue tu pedido en vivo</li>
          <li>Guarda tus direcciones</li>
        </ul>
      </section>

      <section className="staff-login__panel">
        <div className="staff-login__card">
          <button type="button" className="staff-login__back" onClick={close}>
            <ArrowLeft size={15} />
            Volver a la tienda
          </button>

          <header className="staff-login__head">
            <span className="staff-login__badge">
              <LockKeyhole size={16} />
            </span>
            <h2>
              {customerSession
                ? "Mi cuenta"
                : confirmation
                  ? "Revisa tu correo"
                  : mode === "login"
                    ? "Ingresa a tu cuenta"
                    : title}
            </h2>
            <p>
              {customerSession
                ? "Tus pedidos y tus datos quedan asociados a esta cuenta."
                : confirmation
                  ? "Si el correo es nuevo, recibirás un enlace para confirmar la cuenta."
                  : mode === "recover"
                    ? inRecoveryCodeStep
                      ? "Escribe el código de 6 dígitos que enviamos a tu correo y elige tu nueva contraseña."
                      : "Escribe tu correo y te enviaremos un código de 6 dígitos para crear una nueva contraseña."
                    : mode === "signup"
                      ? "Guarda tus pedidos y tus datos de entrega para la próxima."
                      : "Correo y contraseña de tu cuenta."}
            </p>
          </header>

          {customerSession ? (
            <div className="staff-login__account">
              <div className="account-auth__profile">
                <span className="account-auth__avatar" aria-hidden="true">
                  {initials(customerSession.fullName)}
                </span>
                <div>
                  <strong>{customerSession.fullName}</strong>
                  <small>{customerSession.email}</small>
                </div>
              </div>
              <button
                type="button"
                className="btn btn--primary staff-login__submit"
                onClick={close}
              >
                Seguir comprando
              </button>
              <button
                type="button"
                className="staff-login__link"
                onClick={async () => {
                  await signOutCustomer();
                  notify("Sesión cerrada", "info");
                  close();
                }}
              >
                <LogOut size={14} />
                Cerrar sesión
              </button>
            </div>
          ) : confirmation ? (
            <div className="staff-login__confirmation" role="status">
              <Mail size={22} />
              <p>
                Después de confirmar el correo podrás ingresar con tu contraseña.
              </p>
              <button
                type="button"
                className="btn btn--ghost staff-login__submit"
                onClick={() => {
                  resetFeedback();
                  setMode("login");
                }}
              >
                Volver a ingresar
              </button>
              <button type="button" className="staff-login__link" onClick={close}>
                Continuar sin cuenta
              </button>
            </div>
          ) : (
            <>
              {mode !== "recover" && (
                <div
                  className="account-auth__tabs"
                  role="tablist"
                  aria-label="Acceso a la cuenta"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === "login"}
                    className={mode === "login" ? "is-active" : ""}
                    onClick={() => {
                      resetFeedback();
                      setMode("login");
                    }}
                  >
                    Ingresar
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === "signup"}
                    className={mode === "signup" ? "is-active" : ""}
                    onClick={() => {
                      resetFeedback();
                      setMode("signup");
                    }}
                  >
                    Crear cuenta
                  </button>
                </div>
              )}

              <form
                className="staff-login__form"
                onSubmit={
                  mode === "recover"
                    ? inRecoveryCodeStep
                      ? handleCompleteRecovery
                      : handleRecover
                    : mode === "signup"
                      ? handleSignup
                      : handleLogin
                }
              >
                {mode === "signup" && (
                  <label className="staff-login__field">
                    <span>Nombre completo</span>
                    <div className="staff-login__control">
                      <UserRound size={16} />
                      <input
                        value={fullName}
                        onChange={(event) => setFullName(event.target.value)}
                        placeholder="Tu nombre"
                        autoComplete="name"
                        required
                        minLength={3}
                      />
                    </div>
                  </label>
                )}

                {inRecoveryCodeStep ? (
                  <>
                    <div className="staff-login__recovery-target" role="status">
                      <MailCheck size={17} />
                      <span>
                        Código enviado a <strong>{email.trim()}</strong>
                      </span>
                    </div>

                    <label className="staff-login__field">
                      <span>Código de verificación</span>
                      <div className="staff-login__control staff-login__control--code">
                        <KeyRound size={16} />
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          autoComplete="one-time-code"
                          placeholder="000000"
                          maxLength={6}
                          value={recoveryCode}
                          onChange={(event) =>
                            setRecoveryCode(
                              normalizeRecoveryCode(event.target.value),
                            )
                          }
                          required
                          autoFocus
                          aria-describedby="recovery-code-hint"
                        />
                      </div>
                      <small
                        id="recovery-code-hint"
                        className="staff-login__field-hint"
                      >
                        Revisa tu bandeja de entrada o spam. También puedes abrir
                        el botón del correo para crear tu contraseña directo.
                      </small>
                    </label>

                    <label className="staff-login__field">
                      <span>Nueva contraseña</span>
                      <div className="staff-login__control">
                        <LockKeyhole size={16} />
                        <input
                          type={showNewPassword ? "text" : "password"}
                          autoComplete="new-password"
                          placeholder="Mínimo 6 caracteres"
                          value={newPassword}
                          onChange={(event) => setNewPassword(event.target.value)}
                          required
                          minLength={6}
                        />
                        <button
                          type="button"
                          className="staff-login__reveal"
                          onClick={() => setShowNewPassword((value) => !value)}
                          aria-label={
                            showNewPassword
                              ? "Ocultar contraseña"
                              : "Mostrar contraseña"
                          }
                        >
                          {showNewPassword ? (
                            <EyeOff size={16} />
                          ) : (
                            <Eye size={16} />
                          )}
                        </button>
                      </div>
                    </label>

                    <label className="staff-login__field">
                      <span>Confirmar contraseña</span>
                      <div className="staff-login__control">
                        <LockKeyhole size={16} />
                        <input
                          type={showNewPassword ? "text" : "password"}
                          autoComplete="new-password"
                          placeholder="Repite la contraseña"
                          value={confirmPassword}
                          onChange={(event) =>
                            setConfirmPassword(event.target.value)
                          }
                          required
                          minLength={6}
                        />
                      </div>
                    </label>
                  </>
                ) : (
                  <>
                    <label className="staff-login__field">
                      <span>Correo</span>
                      <div className="staff-login__control">
                        <Mail size={16} />
                        <input
                          type="email"
                          autoComplete={mode === "login" ? "username" : "email"}
                          inputMode="email"
                          placeholder="tu correo"
                          value={email}
                          onChange={(event) => setEmail(event.target.value)}
                          required
                          autoFocus
                        />
                      </div>
                    </label>

                    {mode !== "recover" && (
                      <label className="staff-login__field">
                        <span>Contraseña</span>
                        <div className="staff-login__control">
                          <LockKeyhole size={16} />
                          <input
                            type={showPassword ? "text" : "password"}
                            autoComplete={
                              mode === "login"
                                ? "current-password"
                                : "new-password"
                            }
                            placeholder="Mínimo 6 caracteres"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            required
                            minLength={6}
                          />
                          <button
                            type="button"
                            className="staff-login__reveal"
                            onClick={() => setShowPassword((value) => !value)}
                            aria-label={
                              showPassword
                                ? "Ocultar contraseña"
                                : "Mostrar contraseña"
                            }
                          >
                            {showPassword ? (
                              <EyeOff size={16} />
                            ) : (
                              <Eye size={16} />
                            )}
                          </button>
                        </div>
                      </label>
                    )}
                  </>
                )}

                <FormError message={error} className="staff-login__error" />
                {notice && (
                  <p className="staff-login__notice" role="status">
                    {notice}
                  </p>
                )}
                {rateLimited && (
                  <div className="staff-login__support" role="alert">
                    <strong>No pudimos enviar más correos por ahora.</strong>
                    <p>
                      Espera unos minutos y vuelve a intentarlo. Si el problema
                      continúa, contacta a soporte.
                    </p>
                    <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
                    <button
                      type="button"
                      className="staff-login__link"
                      onClick={close}
                    >
                      Continuar sin cuenta
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  className="btn btn--primary staff-login__submit"
                  disabled={busy || (cooldown > 0 && !inRecoveryCodeStep)}
                >
                  {busy ? (
                    <>
                      <Loader2 size={16} className="staff-login__spin" />
                      {inRecoveryCodeStep ? "Guardando…" : "Procesando…"}
                    </>
                  ) : inRecoveryCodeStep ? (
                    "Guardar nueva contraseña"
                  ) : cooldown > 0 ? (
                    mode === "recover" ? (
                      `Reenviar en ${cooldown}s`
                    ) : (
                      `Reintentar en ${cooldown}s`
                    )
                  ) : mode === "recover" ? (
                    "Enviar código"
                  ) : mode === "signup" ? (
                    "Crear mi cuenta"
                  ) : (
                    "Ingresar"
                  )}
                </button>

                {inRecoveryCodeStep && (
                  <>
                    <button
                      type="button"
                      className="staff-login__link"
                      disabled={busy || cooldown > 0}
                      onClick={() => void handleResendRecoveryCode()}
                    >
                      {cooldown > 0
                        ? `Reenviar código en ${cooldown}s`
                        : "Reenviar código"}
                    </button>
                    <button
                      type="button"
                      className="staff-login__link"
                      disabled={busy}
                      onClick={() => {
                        setError("");
                        setNotice("");
                        setRateLimited(false);
                        setRecoveryStep("email");
                        setRecoveryCode("");
                        setNewPassword("");
                        setConfirmPassword("");
                        setShowNewPassword(false);
                      }}
                    >
                      Usar otro correo
                    </button>
                  </>
                )}

                {mode === "login" && (
                  <button
                    type="button"
                    className="staff-login__link"
                    onClick={() => {
                      resetFeedback();
                      setMode("recover");
                    }}
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                )}
                {mode === "recover" && (
                  <button
                    type="button"
                    className="staff-login__link"
                    onClick={() => {
                      resetFeedback();
                      setMode("login");
                    }}
                  >
                    Volver a ingresar
                  </button>
                )}
              </form>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
