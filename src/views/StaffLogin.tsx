import { useState, type FormEvent } from "react";
import { ArrowLeft, Eye, EyeOff, Loader2, LockKeyhole, Mail } from "lucide-react";
import { Brand } from "../components/UI";
import { useApp } from "../store";

export default function StaffLogin() {
  const { signIn, authBusy, setRole } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const result = await signIn(email, password);
    if (!result.ok) {
      setError(result.error ?? "No pudimos iniciar sesión.");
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
            <h2>Ingreso del personal</h2>
            <p>Correo y contraseña de tu cuenta DomiTacos.</p>
          </header>

          <form className="staff-login__form" onSubmit={handleSubmit}>
            <label className="staff-login__field">
              <span>Correo</span>
              <div className="staff-login__control">
                <Mail size={16} />
                <input
                  type="email"
                  autoComplete="username"
                  inputMode="email"
                  placeholder="nombre@domitacos.co"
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
                "Entrar al panel"
              )}
            </button>
          </form>

          <p className="staff-login__hint">
            ¿No tienes cuenta? Pide a la administradora que cree tu usuario en
            Supabase y te asigne un rol.
          </p>
        </div>
      </section>
    </main>
  );
}
