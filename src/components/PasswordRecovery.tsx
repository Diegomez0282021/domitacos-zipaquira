import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, Loader2, LockKeyhole, ShieldCheck } from "lucide-react";
import { Modal, useToast } from "./UI";
import { supabase } from "../db/client";

/**
 * Pantalla que aparece cuando el usuario abre el enlace de recuperación enviado
 * por Supabase Auth. No usa EmailJS: el token de recuperación lo valida el
 * servidor de autenticación y la contraseña se cambia con `updateUser`.
 */
export default function PasswordRecovery() {
  const { notify } = useToast();
  const [open, setOpen] = useState(
    () =>
      typeof window !== "undefined" &&
      /(?:^|[#&])type=recovery(?:&|$)/.test(window.location.hash),
  );
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setOpen(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const client = supabase;
  if (!client) return null;

  const finish = async () => {
    await client.auth.signOut();
    window.history.replaceState(null, "", window.location.pathname);
    window.location.reload();
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (password.length < 6) {
      setError("La contraseña debe tener al menos 6 caracteres.");
      return;
    }
    if (password !== confirm) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setBusy(true);
    try {
      const { error: updateError } = await client.auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message);
        return;
      }
      setDone(true);
      notify("Contraseña actualizada. Inicia sesión con tu nueva contraseña.", "info");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => void finish()}
      position="center"
      className="account-auth"
      label="Cerrar recuperación de contraseña"
    >
      <div className="account-auth__head">
        <span className="account-auth__badge">
          <LockKeyhole size={20} />
        </span>
        <div>
          <span className="eyebrow eyebrow--small">DomiTacos</span>
          <h2>{done ? "Contraseña actualizada" : "Nueva contraseña"}</h2>
          <p>
            {done
              ? "Por seguridad, vuelve a iniciar sesión con tu contraseña nueva."
              : "Elige una contraseña segura para tu cuenta."}
          </p>
        </div>
      </div>

      <div className="account-auth__body">
        {done ? (
          <>
            <div className="account-auth__confirmation" role="status">
              <ShieldCheck size={22} />
              <strong>Listo</strong>
              <p>Tu contraseña se cambió correctamente.</p>
            </div>
            <button
              type="button"
              className="btn btn--primary btn--full"
              onClick={() => void finish()}
            >
              Ir a iniciar sesión
            </button>
          </>
        ) : (
          <form className="account-auth__form" onSubmit={handleSubmit}>
            <label className="staff-login__field">
              <span>Nueva contraseña</span>
              <div className="staff-login__control">
                <LockKeyhole size={16} />
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  autoFocus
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

            <label className="staff-login__field">
              <span>Confirmar contraseña</span>
              <div className="staff-login__control">
                <LockKeyhole size={16} />
                <input
                  type={showPassword ? "text" : "password"}
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  placeholder="Repite la contraseña"
                  autoComplete="new-password"
                  required
                  minLength={6}
                />
              </div>
            </label>

            {error && (
              <p className="staff-login__error" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="btn btn--primary btn--full"
              disabled={busy}
            >
              {busy ? (
                <>
                  <Loader2 size={16} className="spin" />
                  Guardando…
                </>
              ) : (
                "Guardar contraseña"
              )}
            </button>
          </form>
        )}
      </div>
    </Modal>
  );
}
