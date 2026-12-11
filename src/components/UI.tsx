import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  BarChart3,
  Bike,
  Check,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  Crown,
  Eye,
  EyeOff,
  HandPlatter,
  Info,
  Loader2,
  LockKeyhole,
  LogOut,
  Mail,
  Moon,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Sun,
  UserRound,
  X,
  XCircle,
} from "lucide-react";
import { createPortal } from "react-dom";
import { useApp } from "../store";
import {
  initials,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  STATUS_LABELS,
  statusTone,
} from "../lib";
import type { OrderStatus, Role, ServiceType } from "../types";
import { dataMode } from "../db/client";
import { roleCanAccess } from "../db/api";

interface ModalBackEntry {
  id: symbol;
  state: unknown;
  url: string;
  onBack: () => void;
}

const modalBackStack: ModalBackEntry[] = [];
let modalBackInProgress = false;

function handleModalPopState(event: PopStateEvent): void {
  const top = modalBackStack.at(-1);
  if (!top) return;

  // A modal gets first chance at Back. Restore the current app entry before
  // closing it so Back doesn't also navigate the page underneath.
  modalBackInProgress = true;
  window.setTimeout(() => {
    modalBackInProgress = false;
  }, 0);
  event.preventDefault();
  event.stopImmediatePropagation();
  window.history.pushState(top.state, "", top.url);
  top.onBack();
}

export function isModalBackInProgress(): boolean {
  return modalBackInProgress;
}

function registerModalBack(onBack: () => void): () => void {
  const entry: ModalBackEntry = {
    id: Symbol("domitacos-modal"),
    state: window.history.state,
    url: window.location.href,
    onBack,
  };
  modalBackStack.push(entry);
  if (modalBackStack.length === 1) {
    window.addEventListener("popstate", handleModalPopState, true);
  }

  return () => {
    const index = modalBackStack.findIndex((item) => item.id === entry.id);
    if (index >= 0) modalBackStack.splice(index, 1);
    if (modalBackStack.length === 0) {
      window.removeEventListener("popstate", handleModalPopState, true);
    }
  };
}

export function TacoMark({ size = 26 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5.2 17.2C5.8 10.9 10.4 6.2 16 6.2s10.2 4.7 10.8 11H5.2Z"
        fill="currentColor"
        opacity=".95"
      />
      <path
        d="M4.4 17.2h23.2c1 0 1.7.9 1.4 1.8l-.6 2.3a2 2 0 0 1-1.9 1.4H5.5a2 2 0 0 1-1.9-1.4L3 19c-.3-.9.4-1.8 1.4-1.8Z"
        fill="currentColor"
      />
      <path
        d="M9 21.7h14"
        stroke="#A63D32"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity=".45"
      />
      <circle cx="12" cy="13" r="1.1" fill="#A63D32" opacity=".55" />
      <circle cx="18.7" cy="11.8" r=".9" fill="#A63D32" opacity=".55" />
      <circle cx="21.2" cy="14.7" r=".7" fill="#A63D32" opacity=".55" />
    </svg>
  );
}

export function Brand({
  tone = "light",
  compact = false,
}: {
  tone?: "light" | "dark";
  compact?: boolean;
}) {
  return (
    <div className={`brand brand--${tone} ${compact ? "brand--compact" : ""}`}>
      <span className="brand__mark">
        <TacoMark size={28} />
      </span>
      {!compact && (
        <span className="brand__word">
          Domi<span>Tacos</span>
          <i className="brand__dot" />
        </span>
      )}
    </div>
  );
}

const roleIcons: Record<Role, ReactNode> = {
  client: <ShoppingBag size={17} />,
  admin: <BarChart3 size={17} />,
  kitchen: <ChefHat size={17} />,
  mesero: <HandPlatter size={17} />,
  delivery: <Bike size={17} />,
  superadmin: <Crown size={17} />,
};

const roles: Role[] = ["client", "admin", "kitchen", "mesero", "delivery", "superadmin"];

interface ToastItem {
  id: number;
  message: string;
  kind: "success" | "info" | "error";
}

const ToastContext = createContext<{
  notify: (message: string, kind?: ToastItem["kind"]) => void;
} | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const notify = useCallback((message: string, kind: ToastItem["kind"] = "success") => {
    counter.current += 1;
    const id = counter.current;
    setToasts((prev) => [...prev.slice(-2), { id, message, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 3400);
  }, []);

  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast--${toast.kind}`}>
            <span className="toast__icon">
              {toast.kind === "success" ? (
                <CheckCircle2 size={17} />
              ) : toast.kind === "error" ? (
                <XCircle size={17} />
              ) : (
                <Info size={17} />
              )}
            </span>
            <span>{toast.message}</span>
            <button
              type="button"
              className="toast__close"
              onClick={() =>
                setToasts((prev) => prev.filter((item) => item.id !== toast.id))
              }
              aria-label="Cerrar notificación"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}

/**
 * Escucha los errores de la capa de datos y los muestra como toast.
 * Debe vivir dentro de ToastProvider.
 */
export function DbErrorListener() {
  const { notify } = useToast();

  useEffect(() => {
    const handler = (event: Event) => {
      const message = (event as CustomEvent<string>).detail;
      notify(message || "No se pudo conectar con la base de datos.", "error");
    };
    window.addEventListener("domitacos:db-error", handler);
    return () => window.removeEventListener("domitacos:db-error", handler);
  }, [notify]);

  return null;
}

export function RoleSwitcher({
  tone = "light",
  align = "right",
}: {
  tone?: "light" | "dark";
  align?: "left" | "right";
}) {
  const {
    state,
    setRole,
    setTheme,
    resetDemo,
    staffSession,
    customerSession,
    signOut,
  } = useApp();
  const { notify } = useToast();
  const [open, setOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open]);

  const choose = (role: Role) => {
    setRole(role);
    setOpen(false);
  };

  // Producción: el público nunca ve la lista de roles. Sin sesión de personal
  // solo aparece "Mi cuenta"; el acceso del equipo queda dentro del modal.
  if (dataMode === "supabase" && !staffSession) {
    const firstName = customerSession?.fullName.trim().split(/\s+/)[0];
    return (
      <>
        <button
          type="button"
          className={`account-trigger account-trigger--${tone}`}
          onClick={() => setAccountOpen(true)}
          aria-haspopup="dialog"
        >
          <UserRound size={16} aria-hidden="true" />
          <span>{firstName ?? "Mi cuenta"}</span>
        </button>
        <CustomerAccountModal
          open={accountOpen}
          onClose={() => setAccountOpen(false)}
          onStaffAccess={() => {
            setAccountOpen(false);
            setRole("admin");
          }}
        />
      </>
    );
  }

  const visibleRoles =
    dataMode === "supabase" && staffSession
      ? roles.filter((role) => roleCanAccess(role, staffSession.role))
      : roles;

  return (
    <div className={`role-switch role-switch--${tone}`} data-role={state.role}>
      <button
        type="button"
        className={`role-switch__trigger ${open ? "is-open" : ""}`}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <span className="role-switch__live" />
        <span className="role-switch__theme-icon" aria-hidden="true">
          {state.theme === "dark" ? <Moon size={12} /> : <Sun size={12} />}
        </span>
        <span className="role-switch__caption">Ver como</span>
        <strong>{ROLE_LABELS[state.role]}</strong>
        <ChevronDown size={14} className="role-switch__chevron" />
      </button>
      {open &&
        createPortal(
          <>
            <button
              type="button"
              className="role-switch__scrim"
              aria-label="Cerrar selector de rol"
              onClick={() => setOpen(false)}
            />
            <div className="role-menu" role="menu">
              <div className="role-menu__head">
                <span className="role-menu__eyebrow">
                  {dataMode === "supabase" ? "Sesión del equipo" : "Experiencia demo"}
                </span>
                <p>
                  {dataMode === "supabase" && staffSession
                    ? `Sesión activa: ${staffSession.email}. Solo se muestran las vistas habilitadas para tu cuenta.`
                    : "Cambia de rol y elige el tema de la interfaz. Todo se guarda en este navegador."}
                </p>
              </div>
              <div className="role-menu__theme">
                <span>
                  {state.theme === "dark" ? <Moon size={14} /> : <Sun size={14} />}
                  Tema
                </span>
                <div>
                  <button
                    type="button"
                    className={state.theme === "light" ? "is-active" : ""}
                    onClick={() => setTheme("light")}
                  >
                    <Sun size={12} />
                    Claro
                  </button>
                  <button
                    type="button"
                    className={state.theme === "dark" ? "is-active" : ""}
                    onClick={() => setTheme("dark")}
                  >
                    <Moon size={12} />
                    Oscuro
                  </button>
                </div>
              </div>
              <div className="role-menu__options">
                {visibleRoles.map((role) => (
                  <button
                    key={role}
                    type="button"
                    role="menuitemradio"
                    aria-checked={state.role === role}
                    className={`role-option ${state.role === role ? "is-active" : ""}`}
                    onClick={() => choose(role)}
                  >
                    <span className="role-option__icon">{roleIcons[role]}</span>
                    <span className="role-option__text">
                      <strong>{ROLE_LABELS[role]}</strong>
                      <small>{ROLE_DESCRIPTIONS[role]}</small>
                    </span>
                    {state.role === role ? (
                      <span className="role-option__check">
                        <Check size={13} />
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
              <div className="role-menu__foot">
                {dataMode === "supabase" ? (
                  <button
                    type="button"
                    className="role-menu__reset"
                    onClick={() => {
                      void signOut();
                      setOpen(false);
                      notify("Sesión cerrada", "info");
                    }}
                  >
                    <LogOut size={13} />
                    Cerrar sesión
                  </button>
                ) : (
                  <button
                    type="button"
                    className="role-menu__reset"
                    onClick={() => {
                      resetDemo();
                      setOpen(false);
                      notify("Datos de la demo restablecidos", "info");
                    }}
                  >
                    <RotateCcw size={13} />
                    Reiniciar datos demo
                  </button>
                )}
                <span>v2.2</span>
              </div>
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}

function CustomerAccountModal({
  open,
  onClose,
  onStaffAccess,
}: {
  open: boolean;
  onClose: () => void;
  onStaffAccess: () => void;
}) {
  const {
    customerSession,
    signInCustomer,
    signUpCustomer,
    signOutCustomer,
    requestPasswordReset,
  } = useApp();
  const { notify } = useToast();
  const [mode, setMode] = useState<"login" | "signup" | "recover">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    setConfirmation(false);
    setResetSent(false);
    setBusy(false);
    setPassword("");
    setMode("login");
  }, [open]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "recover") {
        const result = await requestPasswordReset(email);
        if (!result.ok) {
          setError(result.error ?? "No pudimos enviar el correo.");
          return;
        }
        setResetSent(true);
        return;
      }
      const result =
        mode === "login"
          ? await signInCustomer(email, password)
          : await signUpCustomer(fullName, email, password);
      if (!result.ok) {
        setError(result.error ?? "No pudimos completar la operación.");
        return;
      }
      if (result.needsConfirmation) {
        setConfirmation(true);
        return;
      }
      notify("Sesión de cliente iniciada", "info");
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      position="center"
      className="account-auth"
      label="Cerrar mi cuenta"
    >
      <div className="account-auth__head">
        <span className="account-auth__badge">
          <UserRound size={20} />
        </span>
        <div>
          <span className="eyebrow eyebrow--small">DomiTacos</span>
          <h2>
            {customerSession
              ? "Mi cuenta"
              : mode === "recover"
                ? "Recuperar contraseña"
                : "Entra a tu cuenta"}
          </h2>
          <p>
            {customerSession
              ? "Tus pedidos y tus datos quedan asociados a esta cuenta."
              : mode === "recover"
                ? "Escribe tu correo y te enviaremos un enlace para crear una nueva contraseña."
                : "Crea tu cuenta para guardar tus pedidos y tus datos de entrega."}
          </p>
        </div>
      </div>

      {customerSession ? (
        <div className="account-auth__body">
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
            className="btn btn--primary btn--full"
            onClick={onClose}
          >
            Seguir comprando
          </button>
          <button
            type="button"
            className="link-button account-auth__logout"
            onClick={async () => {
              await signOutCustomer();
              notify("Sesión cerrada", "info");
              onClose();
            }}
          >
            <LogOut size={14} />
            Cerrar sesión
          </button>
          <p className="account-auth__privacy">
            <ShieldCheck size={13} /> Usamos tus datos solo para gestionar tus
            pedidos y entregas.
          </p>
        </div>
      ) : confirmation ? (
        <div className="account-auth__body">
          <div className="account-auth__confirmation" role="status">
            <Mail size={22} />
            <strong>Revisa tu correo</strong>
            <p>
              Si el correo es nuevo, recibirás un enlace para confirmar la cuenta.
              Después podrás iniciar sesión con tu contraseña.
            </p>
          </div>
          <button type="button" className="btn btn--ghost btn--full" onClick={onClose}>
            Volver a la tienda
          </button>
        </div>
      ) : resetSent ? (
        <div className="account-auth__body">
          <div className="account-auth__confirmation" role="status">
            <Mail size={22} />
            <strong>Revisa tu correo</strong>
            <p>
              Si el correo está registrado, recibirás un enlace para restablecer
              tu contraseña. Revisa también la carpeta de spam.
            </p>
          </div>
          <button
            type="button"
            className="btn btn--ghost btn--full"
            onClick={() => {
              setResetSent(false);
              setMode("login");
            }}
          >
            Volver a ingresar
          </button>
        </div>
      ) : (
        <div className="account-auth__body">
          {mode !== "recover" && (
            <div className="account-auth__tabs" role="tablist" aria-label="Cuenta de cliente">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "login"}
                className={mode === "login" ? "is-active" : ""}
                onClick={() => {
                  setMode("login");
                  setError("");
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
                  setMode("signup");
                  setError("");
                }}
              >
                Crear cuenta
              </button>
            </div>
          )}

          <form className="account-auth__form" onSubmit={handleSubmit}>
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
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="tu@correo.com"
                  autoComplete={mode === "login" ? "username" : "email"}
                  inputMode="email"
                  required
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
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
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
            )}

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
                  Procesando…
                </>
              ) : mode === "login" ? (
                "Ingresar"
              ) : mode === "signup" ? (
                "Crear mi cuenta"
              ) : (
                "Enviar enlace"
              )}
            </button>

            {mode === "login" && (
              <button
                type="button"
                className="staff-login__link"
                onClick={() => {
                  setMode("recover");
                  setError("");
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
                  setMode("login");
                  setError("");
                }}
              >
                Volver a ingresar
              </button>
            )}
          </form>

          <p className="account-auth__privacy">
            <ShieldCheck size={13} /> No compartimos tus datos. La cuenta es solo
            para tus pedidos.
          </p>
          <div className="account-auth__staff">
            <button type="button" className="link-button" onClick={onStaffAccess}>
              <LockKeyhole size={13} />
              Acceso para el equipo
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/**
 * Control visible de tema. Reutiliza el mismo estado y la misma función
 * `setTheme` del contexto: no crea un sistema de temas paralelo.
 */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const { state, setTheme } = useApp();
  const isDark = state.theme === "dark";
  const nextTheme = isDark ? "light" : "dark";

  return (
    <button
      type="button"
      className={`theme-toggle ${isDark ? "is-dark" : ""} ${className}`.trim()}
      onClick={() => setTheme(nextTheme)}
      aria-label={`Cambiar a tema ${nextTheme === "dark" ? "oscuro" : "claro"}`}
      aria-pressed={isDark}
      title={`Cambiar a tema ${nextTheme === "dark" ? "oscuro" : "claro"}`}
    >
      {isDark ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
      <span className="theme-toggle__label">
        {isDark ? "Modo claro" : "Modo oscuro"}
      </span>
    </button>
  );
}

export function StatusBadge({
  status,
  label,
  kitchen = false,
  dot = true,
  serviceType,
}: {
  status: OrderStatus;
  label?: string;
  kitchen?: boolean;
  dot?: boolean;
  serviceType?: ServiceType;
}) {
  const kitchenLabels: Record<OrderStatus, string> = {
    pending: "Pendiente",
    preparing: "Pendiente",
    ready: "Listo",
    picked_up: "Recogido",
    on_the_way: "En camino",
    delivered: "Entregado",
  };
  const dineInLabels: Record<OrderStatus, string> = {
    pending: "Recibido",
    preparing: "En cocina",
    ready: "Listo para servir",
    picked_up: "En tu mesa",
    on_the_way: "En tu mesa",
    delivered: "Servido",
  };
  const text = label
    ? label
    : kitchen
      ? kitchenLabels[status]
      : serviceType === "dine_in"
        ? dineInLabels[status]
        : STATUS_LABELS[status];
  return (
    <span className={`status-badge status-badge--${statusTone[status]}`}>
      {dot && <span className="status-badge__dot" />}
      {text}
    </span>
  );
}

export function Modal({
  open,
  onClose,
  children,
  className = "",
  position = "center",
  label,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  position?: "center" | "right" | "full";
  label: string;
}) {
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previousBodyOverflow = document.body.style.overflow;
    const previousRootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    const unregisterModalBack = registerModalBack(() => onCloseRef.current());
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      unregisterModalBack();
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousRootOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className={`modal modal--${position}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <button
        type="button"
        className="modal__backdrop"
        aria-label={label}
        onClick={onClose}
      />
      <div className={`modal__panel ${className}`} id={titleId}>
        {children}
      </div>
    </div>
  );
}

export function Avatar({
  name,
  size = "md",
  tone = "warm",
}: {
  name: string;
  size?: "sm" | "md" | "lg";
  tone?: "warm" | "green" | "dark";
}) {
  const letters = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  return (
    <span className={`avatar avatar--${size} avatar--${tone}`} aria-hidden="true">
      {letters}
    </span>
  );
}

export function EmptyIcon({ role }: { role: Role }) {
  return <span className={`empty-icon empty-icon--${role}`}>{roleIcons[role]}</span>;
}
