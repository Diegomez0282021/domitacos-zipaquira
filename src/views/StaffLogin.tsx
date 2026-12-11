import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  LogOut,
  Mail,
  UserRound,
} from "lucide-react";
import { Brand, useToast } from "../components/UI";
import { initials } from "../lib";
import { SUPPORT_EMAIL } from "../data";
import { useApp } from "../store";

const isRateLimitError = (message?: string) =>
  /rate limit|límite de .*correos|too many/i.test(message ?? "");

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
    signOutCustomer,
    customerSession,
    setRole,
  } = useApp();
  const { notify } = useToast();
  const [mode, setMode] = useState<"login" | "signup" | "recover">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
        setError(result.error ?? "No pudimos enviar el correo.");
        if (isRateLimitError(result.error)) {
          setRateLimited(true);
          setCooldown(120);
        }
        return;
      }
      setNotice(
        "Si el correo existe, recibirás un enlace para restablecer tu contraseña.",
      );
      setCooldown(60);
    } finally {
      setBusy(false);
    }
  };

  const title =
    mode === "recover"
      ? "Recuperar contraseña"
      : mode === "signup"
        ? "Crea tu cuenta"
        : "Ingresa a tu cuenta";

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
                    ? "Escribe tu correo y te enviaremos un enlace para crear una nueva contraseña."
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
                    ? handleRecover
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
                          mode === "login" ? "current-password" : "new-password"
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
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </label>
                )}

                {error && (
                  <p className="staff-login__error" role="alert">
                    {error}
                  </p>
                )}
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
                  disabled={busy || cooldown > 0}
                >
                  {busy ? (
                    <>
                      <Loader2 size={16} className="staff-login__spin" />
                      Procesando…
                    </>
                  ) : cooldown > 0 ? (
                    mode === "recover" ? (
                      `Reenviar en ${cooldown}s`
                    ) : (
                      `Reintentar en ${cooldown}s`
                    )
                  ) : mode === "recover" ? (
                    "Enviar enlace"
                  ) : mode === "signup" ? (
                    "Crear mi cuenta"
                  ) : (
                    "Ingresar"
                  )}
                </button>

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
