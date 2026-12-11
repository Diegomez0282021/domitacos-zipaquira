import { useState, type FormEvent } from "react";
import { ArrowLeft, Eye, EyeOff, Loader2, LockKeyhole, Mail } from "lucide-react";
import { Brand } from "../components/UI";
import { useApp } from "../store";

export default function StaffLogin() {
  const { signIn, authBusy, setRole, requestPasswordReset } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [mode, setMode] = useState<"login" | "recover">("login");
  const [recoverBusy, setRecoverBusy] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const result = await signIn(email, password);
    if (!result.ok) {
      setError(result.error ?? "No pudimos iniciar sesión.");
    }
  };

  const handleRecover = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setRecoverBusy(true);
    try {
      const result = await requestPasswordReset(email);
      if (!result.ok) {
        setError(result.error ?? "No pudimos enviar el correo.");
        return;
      }
      setNotice(
        "Si el correo existe, recibirás un enlace para restablecer tu contraseña.",
      );
    } finally {
      setRecoverBusy(false);
    }
  };

  return (
    <main className="staff-login">
      <section className="staff-login__intro">
        <Brand tone="dark" />
        <div className="staff-login__pitch">
          <span className="eyebrow">Panel del equipo</span>
          <h1>Todo el servicio, en una sola pantalla.</h1>
          <p>
            Cocina, mesas, domicilios y reportes en tiempo real. Ingresa con la
            cuenta que te asignó la administradora.
          </p>
        </div>
        <ul className="staff-login__points">
          <li>Pedidos sincronizados al instante</li>
          <li>Cobros y mesas sin papeles</li>
          <li>Reportes del día siempre al día</li>
        </ul>
      </section>

      <section className="staff-login__panel">
        <div className="staff-login__card">
          <button
            type="button"
            className="staff-login__back"
            onClick={() => setRole("client")}
          >
            <ArrowLeft size={15} />
            Volver a la tienda
          </button>

          <header className="staff-login__head">
            <span className="staff-login__badge">
              <LockKeyhole size={16} />
            </span>
            <h2>{mode === "recover" ? "Recuperar contraseña" : "Ingreso del personal"}</h2>
            <p>
              {mode === "recover"
                ? "Escribe tu correo y te enviaremos un enlace para crear una nueva contraseña."
                : "Correo y contraseña de tu cuenta DomiTacos."}
            </p>
          </header>

          {mode === "recover" ? (
            <form className="staff-login__form" onSubmit={handleRecover}>
              <label className="staff-login__field">
                <span>Correo</span>
                <div className="staff-login__control">
                  <Mail size={16} />
                  <input
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    placeholder="tu correo"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    autoFocus
                  />
                </div>
              </label>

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

              <button
                type="submit"
                className="btn btn--primary staff-login__submit"
                disabled={recoverBusy}
              >
                {recoverBusy ? (
                  <>
                    <Loader2 size={16} className="staff-login__spin" />
                    Enviando…
                  </>
                ) : (
                  "Enviar enlace"
                )}
              </button>

              <button
                type="button"
                className="staff-login__link"
                onClick={() => {
                  setMode("login");
                  setError("");
                  setNotice("");
                }}
              >
                Volver a ingresar
              </button>
            </form>
          ) : (
            <>
              <form className="staff-login__form" onSubmit={handleSubmit}>
                <label className="staff-login__field">
                  <span>Correo</span>
                  <div className="staff-login__control">
                    <Mail size={16} />
                    <input
                      type="email"
                      autoComplete="username"
                      inputMode="email"
                      placeholder="tu correo"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      required
                      autoFocus
                    />
                  </div>
                </label>

                <label className="staff-login__field">
                  <span>Contraseña</span>
                  <div className="staff-login__control">
                    <LockKeyhole size={16} />
                    <input
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="••••••••"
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
                        showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                      }
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </label>

                {error && (
                  <p className="staff-login__error" role="alert">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  className="btn btn--primary staff-login__submit"
                  disabled={authBusy}
                >
                  {authBusy ? (
                    <>
                      <Loader2 size={16} className="staff-login__spin" />
                      Ingresando…
                    </>
                  ) : (
                    "Ingresar"
                  )}
                </button>
                <button
                  type="button"
                  className="staff-login__link"
                  onClick={() => {
                    setMode("recover");
                    setError("");
                    setNotice("");
                  }}
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </form>

              <p className="staff-login__hint">
                Si necesitas acceso, contacta al responsable de tu área.
              </p>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
