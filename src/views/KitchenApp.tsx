import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Bike,
  Check,
  ChefHat,
  Clock3,
  HandPlatter,
  MessageCircle,
  Play,
  Printer,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useApp } from "../store";
import { Avatar, Brand, RoleSwitcher, useToast } from "../components/UI";
import type { Order } from "../types";
import { formatClock, money, orderItemsCount } from "../lib";
import { needsWhatsappConfirmationBeforeKitchen } from "../lib/orderActions";
import { printThermalTickets } from "../lib/thermalTicket";

type KitchenColumn = "pending" | "ready";

const columns: Array<{
  id: KitchenColumn;
  title: string;
  helper: string;
  color: string;
}> = [
  { id: "pending", title: "Pendientes", helper: "Por preparar", color: "gold" },
  { id: "ready", title: "Listos", helper: "Para servir o recoger", color: "green" },
];

const KITCHEN_SOUND_KEY = "domitacos-kitchen-sound";
const KITCHEN_AUTO_PRINT_KEY = "domitacos-kitchen-auto-print";

/** Llamada de trompeta de mariachi: sol–do–mi–sol, con la última nota sostenida. */
const KITCHEN_TRUMPET_CALL = [
  { freq: 392.0, at: 0, duration: 0.13, level: 0.036 }, // Sol4
  { freq: 523.25, at: 0.14, duration: 0.13, level: 0.04 }, // Do5
  { freq: 659.25, at: 0.28, duration: 0.13, level: 0.044 }, // Mi5
  { freq: 783.99, at: 0.42, duration: 0.95, level: 0.046 }, // Sol5
];

/** Segunda trompeta en tercera armoniosa para el remate. */
const KITCHEN_TRUMPET_HARMONY = { freq: 659.25, at: 0.42, duration: 0.95, level: 0.032 };

/** Contratiempo cálido de marimba grave (do–sol–do), como base de son. */
const KITCHEN_MARIMBA_BASS = [
  { freq: 130.81, at: 0, duration: 0.42, level: 0.05 }, // Do3
  { freq: 196.0, at: 0.28, duration: 0.42, level: 0.042 }, // Sol3
  { freq: 130.81, at: 0.56, duration: 0.85, level: 0.048 }, // Do3
];

function readSoundPreference() {
  try {
    return window.localStorage.getItem(KITCHEN_SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

function readAutoPrintPreference() {
  try {
    return window.localStorage.getItem(KITCHEN_AUTO_PRINT_KEY) !== "off";
  } catch {
    return true;
  }
}

function getAudioContext(holder: { current: AudioContext | null }): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!holder.current) {
    try {
      holder.current = new Ctor();
    } catch {
      return null;
    }
  }
  if (holder.current.state === "suspended") {
    void holder.current.resume().catch(() => undefined);
  }
  return holder.current;
}

function playMarimbaNote(
  context: AudioContext,
  destination: AudioNode,
  freq: number,
  noteStart: number,
  duration: number,
  level: number,
) {
  const fundamental = context.createOscillator();
  const fundamentalGain = context.createGain();
  fundamental.type = "triangle";
  fundamental.frequency.setValueAtTime(freq, noteStart);
  fundamentalGain.gain.setValueAtTime(0, noteStart);
  fundamentalGain.gain.linearRampToValueAtTime(level, noteStart + 0.015);
  fundamentalGain.gain.exponentialRampToValueAtTime(0.0001, noteStart + duration);
  fundamental.connect(fundamentalGain).connect(destination);
  fundamental.start(noteStart);
  fundamental.stop(noteStart + duration + 0.05);

  // Armónico breve tipo lámina de marimba: da calidez sin volumen alto.
  const harmonic = context.createOscillator();
  const harmonicGain = context.createGain();
  harmonic.type = "sine";
  harmonic.frequency.setValueAtTime(freq * 4, noteStart);
  harmonicGain.gain.setValueAtTime(0, noteStart);
  harmonicGain.gain.linearRampToValueAtTime(level * 0.2, noteStart + 0.012);
  harmonicGain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.16);
  harmonic.connect(harmonicGain).connect(destination);
  harmonic.start(noteStart);
  harmonic.stop(noteStart + 0.2);
}

function playTrumpetNote(
  context: AudioContext,
  destination: AudioNode,
  freq: number,
  noteStart: number,
  duration: number,
  level: number,
) {
  const release = Math.min(0.14, duration * 0.45);
  const noteEnd = noteStart + duration;

  // Dos trompetas ligeramente desafinadas dan el brillo coral del mariachi.
  const filter = context.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.value = 0.8;
  filter.frequency.setValueAtTime(900, noteStart);
  filter.frequency.linearRampToValueAtTime(2200, noteStart + 0.05);
  filter.frequency.setValueAtTime(2200, Math.max(noteStart + 0.05, noteEnd - release));
  filter.frequency.linearRampToValueAtTime(1300, noteEnd + 0.12);

  const envelope = context.createGain();
  envelope.gain.setValueAtTime(0, noteStart);
  envelope.gain.linearRampToValueAtTime(level, noteStart + 0.028);
  envelope.gain.setValueAtTime(level, Math.max(noteStart + 0.028, noteEnd - release));
  envelope.gain.exponentialRampToValueAtTime(0.0001, noteEnd + 0.12);
  filter.connect(envelope).connect(destination);

  const detunes = [-5, 5];
  const oscillators = detunes.map((cents) => {
    const oscillator = context.createOscillator();
    oscillator.type = "sawtooth";
    const detunedFreq = freq * Math.pow(2, cents / 1200);
    oscillator.frequency.setValueAtTime(detunedFreq, noteStart);
    oscillator.connect(filter);
    oscillator.start(noteStart);
    oscillator.stop(noteEnd + 0.18);
    return oscillator;
  });

  // Vibrato suave en las notas sostenidas, típico de la trompeta ranchera.
  if (duration > 0.3) {
    const lfo = context.createOscillator();
    const lfoGain = context.createGain();
    lfo.type = "sine";
    lfo.frequency.setValueAtTime(5.4, noteStart);
    lfoGain.gain.setValueAtTime(0, noteStart);
    lfoGain.gain.linearRampToValueAtTime(freq * 0.008, noteStart + 0.22);
    lfo.connect(lfoGain);
    oscillators.forEach((oscillator) => lfoGain.connect(oscillator.frequency));
    lfo.start(noteStart);
    lfo.stop(noteEnd + 0.18);
  }
}

/** Llamada breve de mariachi (trompetas y marimba grave), festiva pero suave. */
function playKitchenChime(context: AudioContext) {
  const start = context.currentTime + 0.03;
  const master = context.createGain();
  master.gain.value = 0.9;
  master.connect(context.destination);

  KITCHEN_TRUMPET_CALL.forEach((note) => {
    playTrumpetNote(context, master, note.freq, start + note.at, note.duration, note.level);
  });
  playTrumpetNote(
    context,
    master,
    KITCHEN_TRUMPET_HARMONY.freq,
    start + KITCHEN_TRUMPET_HARMONY.at,
    KITCHEN_TRUMPET_HARMONY.duration,
    KITCHEN_TRUMPET_HARMONY.level,
  );

  KITCHEN_MARIMBA_BASS.forEach((note) => {
    playMarimbaNote(context, master, note.freq, start + note.at, note.duration, note.level);
  });
}

export default function KitchenApp() {
  const { state, storeInfo, staffSession, updateOrderStatus, ready } = useApp();
  const { notify } = useToast();
  const [now, setNow] = useState(Date.now());
  const [mobileColumn, setMobileColumn] = useState<KitchenColumn>("pending");
  const [soundOn, setSoundOn] = useState(readSoundPreference);
  const [autoPrint, setAutoPrint] = useState(readAutoPrintPreference);
  const [bellOpen, setBellOpen] = useState(false);
  const [bellPulse, setBellPulse] = useState(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const seenOrderIdsRef = useRef<Set<string>>(new Set());
  const initializedOrdersRef = useRef(false);
  const bellTimerRef = useRef<number | null>(null);

  const chef = useMemo(() => {
    if (!staffSession) {
      return state.staff.find(
        (member) => member.role === "Taquero" || member.role === "Cocina",
      );
    }
    return (
      state.staff.find((member) => member.profileId === staffSession.id) ??
      state.staff.find(
        (member) =>
          (member.role === "Taquero" || member.role === "Cocina") &&
          member.name.trim().toLowerCase() ===
            staffSession.fullName.trim().toLowerCase(),
      ) ??
      state.staff.find(
        (member) => member.role === "Taquero" || member.role === "Cocina",
      )
    );
  }, [staffSession, state.staff]);
  const chefName = chef?.name ?? staffSession?.fullName ?? "Cocina DomiTacos";

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(KITCHEN_SOUND_KEY, soundOn ? "on" : "off");
    } catch {
      // El navegador puede bloquear el almacenamiento local.
    }
  }, [soundOn]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        KITCHEN_AUTO_PRINT_KEY,
        autoPrint ? "on" : "off",
      );
    } catch {
      // El navegador puede bloquear el almacenamiento local.
    }
  }, [autoPrint]);

  // Desbloquea el audio con la primera interacción del taquero.
  useEffect(() => {
    const unlock = () => {
      const context = getAudioContext(audioContextRef);
      if (context?.state === "suspended") {
        void context.resume().catch(() => undefined);
      }
    };
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(
    () => () => {
      if (bellTimerRef.current) window.clearTimeout(bellTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!bellOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setBellOpen(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [bellOpen]);

  const kitchenOrders = useMemo(
    () => state.orders.filter((order) => ["pending", "preparing", "ready"].includes(order.status)),
    [state.orders],
  );

  const pendingOrders = useMemo(
    () =>
      kitchenOrders
        .filter((order) => order.status === "pending" || order.status === "preparing")
        .slice()
        .sort((a, b) => a.createdAt - b.createdAt),
    [kitchenOrders],
  );

  const grouped = {
    pending: pendingOrders,
    ready: kitchenOrders.filter((order) => order.status === "ready"),
  };

  useEffect(() => {
    if (!ready) return;
    const kitchenIds = state.orders
      .filter((order) => ["pending", "preparing", "ready"].includes(order.status))
      .filter((order) => !needsWhatsappConfirmationBeforeKitchen(order))
      .map((order) => order.id);

    if (!initializedOrdersRef.current) {
      initializedOrdersRef.current = true;
      kitchenIds.forEach((id) => seenOrderIdsRef.current.add(id));
      return;
    }

    const fresh = state.orders.filter(
      (order) =>
        order.status === "pending" &&
        !needsWhatsappConfirmationBeforeKitchen(order) &&
        !seenOrderIdsRef.current.has(order.id),
    );
    kitchenIds.forEach((id) => seenOrderIdsRef.current.add(id));
    if (fresh.length === 0) return;

    if (soundOn) {
      const context = getAudioContext(audioContextRef);
      if (context) playKitchenChime(context);
    }

    if (autoPrint) {
      void printThermalTickets(fresh, storeInfo).then((ok) => {
        if (!ok) {
          notify(
            "No se pudo imprimir la comanda automáticamente. Revisa la mini impresora.",
            "error",
          );
        }
      });
    }

    setBellPulse(true);
    if (bellTimerRef.current) window.clearTimeout(bellTimerRef.current);
    bellTimerRef.current = window.setTimeout(() => {
      setBellPulse(false);
      bellTimerRef.current = null;
    }, 3200);
    notify(
      fresh.length === 1
        ? `Nuevo pedido ${fresh[0].code} en cocina`
        : `${fresh.length} pedidos nuevos en cocina`,
    );
  }, [state.orders, ready, soundOn, autoPrint, storeInfo, notify]);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    notify(next ? "Sonido activado" : "Sonido silenciado", "info");
  };

  const testSound = () => {
    const context = getAudioContext(audioContextRef);
    if (context) {
      playKitchenChime(context);
    } else {
      notify("Tu navegador no permite reproducir audio", "info");
    }
  };

  const focusOrder = (order: Order) => {
    setBellOpen(false);
    setMobileColumn("pending");
    window.setTimeout(() => {
      document.getElementById(`kds-${order.id}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 60);
  };

  const advance = (order: Order) => {
    // El taquero no manipula pantallas para comandas de mesa: esas las sirve
    // y marca el mesero. Solo los domicilios se marcan como listos en cocina.
    if (order.serviceType !== "delivery") return;
    if (needsWhatsappConfirmationBeforeKitchen(order)) {
      notify(
        "Confirma el WhatsApp del pedido antes de prepararlo",
        "info",
      );
      return;
    }
    if (order.status !== "ready") {
      void updateOrderStatus(order.id, "ready");
      notify(`${order.code} está listo para recoger`);
    }
  };

  return (
    <div className="kitchen-app">
      <header className="kitchen-topbar">
        <div className="kitchen-topbar__brand">
          <Brand />
          <span className="kitchen-mode">
            <ChefHat size={13} />
            Modo cocina
          </span>
        </div>

        <div className="kitchen-topbar__center">
          <span className="kitchen-live">
            <span className="live-dot" />
            Cocina {storeInfo.name}
          </span>
          <span className="kitchen-clock">{formatClock(now)}</span>
        </div>

        <div className="kitchen-topbar__actions">
          <button
            type="button"
            className={`kitchen-bell ${pendingOrders.length > 0 ? "has-pending" : ""} ${bellPulse ? "is-ringing" : ""}`}
            onClick={() => setBellOpen((value) => !value)}
            aria-label={`Notificaciones de cocina: ${pendingOrders.length} pedidos pendientes`}
            aria-expanded={bellOpen}
            aria-controls="kitchen-bell-panel"
            aria-haspopup="dialog"
          >
            <Bell size={17} />
            {pendingOrders.length > 0 && (
              <b className="kitchen-bell__badge">{pendingOrders.length}</b>
            )}
          </button>
          <button
            type="button"
            className={`kitchen-sound ${soundOn ? "is-on" : ""}`}
            onClick={toggleSound}
            aria-label={soundOn ? "Silenciar sonido" : "Activar sonido"}
            aria-pressed={soundOn}
            title={soundOn ? "Sonido activado" : "Sonido silenciado"}
          >
            {soundOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
          <RoleSwitcher />
          <div className="kitchen-user">
            <Avatar name={chefName} size="sm" tone="green" />
            <span>
              <strong>{chefName.split(" ")[0]}</strong>
              <small>{chef?.role ?? "Taquero"}</small>
            </span>
          </div>
        </div>
      </header>

      {bellOpen && (
        <div
          className="kitchen-bell-layer"
          onClick={(event) => {
            if (event.target === event.currentTarget) setBellOpen(false);
          }}
        >
          <div
            className="kitchen-bell__popover"
            id="kitchen-bell-panel"
            role="dialog"
            aria-label="Pedidos pendientes en cocina"
          >
            <div className="kitchen-bell__head">
              <div>
                <span className="eyebrow eyebrow--small kitchen-eyebrow">Campanita</span>
                <strong>Pedidos nuevos</strong>
                <small>
                  {pendingOrders.length === 0
                    ? "Todo al día"
                    : `${pendingOrders.length} ${
                        pendingOrders.length === 1
                          ? "comanda pendiente"
                          : "comandas pendientes"
                      }`}
                </small>
              </div>
              <button
                type="button"
                className="kitchen-bell__close"
                onClick={() => setBellOpen(false)}
                aria-label="Cerrar notificaciones"
              >
                <X size={15} />
              </button>
            </div>

            <div className="kitchen-bell__sound">
              <span>
                {soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
                Sonido de nuevos pedidos
              </span>
              <div>
                <button
                  type="button"
                  className={`kitchen-bell__toggle ${soundOn ? "is-on" : ""}`}
                  onClick={toggleSound}
                  aria-pressed={soundOn}
                >
                  {soundOn ? "Activado" : "Silenciado"}
                </button>
                <button type="button" className="kitchen-bell__test" onClick={testSound}>
                  <Play size={11} /> Probar
                </button>
              </div>
            </div>

            <div className="kitchen-bell__list">
              {pendingOrders.length === 0 ? (
                <p className="kitchen-bell__empty">No hay pedidos esperando en cocina.</p>
              ) : (
                pendingOrders.map((order) => {
                  const itemCount = orderItemsCount(order);
                  const noteCount = order.items.filter((item) => item.notes).length;
                  const dineIn = order.serviceType === "dine_in";
                  return (
                    <button
                      type="button"
                      key={order.id}
                      className="kitchen-bell__item"
                      onClick={() => focusOrder(order)}
                    >
                      <span className="kitchen-bell__code">{order.code}</span>
                      <span className="kitchen-bell__info">
                        <strong>{order.customerName}</strong>
                        <small>
                          {dineIn
                            ? `Mesa ${order.tableNumber} · ${order.tableZone}`
                            : "Domicilio"}{" "}
                          · {itemCount} ítems · {formatClock(order.createdAt)}
                        </small>
                      </span>
                      {noteCount > 0 && (
                        <span
                          className="kitchen-bell__notes"
                          title={`${noteCount} observaciones`}
                        >
                          <MessageCircle size={12} />
                          {noteCount}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
            {pendingOrders.length > 0 && (
              <small className="kitchen-bell__hint">
                Toca un pedido para ubicarlo en la cocina
              </small>
            )}
          </div>
        </div>
      )}

      <main className="kitchen-content">
        <div className="kitchen-head">
          <div>
            <span className="eyebrow eyebrow--small kitchen-eyebrow">
              <span className="eyebrow__line" />
              Servicio en vivo
            </span>
            <h1>Cocina en <em>movimiento</em></h1>
            <p>
              Comandas en orden de llegada. Marca como listo solo los domicilios;
              las mesas las sirve el mesero.
            </p>
          </div>
          <div className="kitchen-head__actions">
            <button
              type="button"
              className={`kitchen-tool ${autoPrint ? "kitchen-tool--accent" : ""}`}
              onClick={() => {
                const next = !autoPrint;
                setAutoPrint(next);
                notify(
                  next
                    ? "Impresión automática de comandas activada"
                    : "Impresión automática desactivada",
                  "info",
                );
              }}
              aria-pressed={autoPrint}
              title="Imprimir automáticamente cada comanda nueva en la mini impresora"
            >
              <Printer size={16} />
              Impresión automática: {autoPrint ? "ON" : "OFF"}
            </button>
            <button
              type="button"
              className="kitchen-tool"
              onClick={() => {
                const sorted = [...kitchenOrders].sort(
                  (a, b) => a.createdAt - b.createdAt,
                );
                void import("../lib/pdf")
                  .then(({ downloadKitchenTurnPdf }) => {
                    downloadKitchenTurnPdf(sorted, storeInfo);
                    notify("PDF del turno generado. Imprímelo cuando quieras.", "info");
                  })
                  .catch(() => {
                    notify("No se pudo generar el PDF del turno.", "error");
                  });
              }}
            >
              <Printer size={16} />
              Generar PDF del turno
            </button>
          </div>
        </div>

        <div className="kitchen-tabs" role="tablist" aria-label="Columnas de cocina">
          {columns.map((column) => (
            <button
              key={column.id}
              type="button"
              className={mobileColumn === column.id ? "is-active" : ""}
              onClick={() => setMobileColumn(column.id)}
            >
              <span className={`kitchen-tab-dot kitchen-tab-dot--${column.color}`} />
              {column.title}
              <b>{grouped[column.id].length}</b>
            </button>
          ))}
        </div>

        <div className="kitchen-board">
          {columns.map((column) => (
            <section
              className={`kitchen-column ${mobileColumn === column.id ? "is-mobile-active" : ""}`}
              key={column.id}
            >
              <div className="kitchen-column__head">
                <div>
                  <span className={`kitchen-column__dot kitchen-column__dot--${column.color}`} />
                  <h2>{column.title}</h2>
                  <span className="kitchen-column__count">{grouped[column.id].length}</span>
                </div>
                <small>{column.helper}</small>
              </div>

              <div className="kitchen-cards">
                {grouped[column.id].length === 0 && (
                  <div className="kitchen-empty">
                    <span>
                      {column.id === "pending" ? <ChefHat size={20} /> : <Check size={20} />}
                    </span>
                    <strong>
                      {column.id === "pending" ? "Todo al día" : "Nada por aquí"}
                    </strong>
                    <p>
                      {column.id === "pending"
                        ? "No hay pedidos esperando."
                        : "Los pedidos aparecerán aquí al avanzar."}
                    </p>
                  </div>
                )}
                {grouped[column.id]
                  .slice()
                  .sort((a, b) => a.createdAt - b.createdAt)
                  .map((order) => (
                    <KitchenCard
                      key={order.id}
                      order={order}
                      now={now}
                      onAdvance={() => advance(order)}
                      onPrint={() => {
                        void printThermalTickets([order], storeInfo).then((ok) => {
                          if (ok) {
                            notify(
                              `Comanda ${order.code} enviada a la mini impresora.`,
                              "info",
                            );
                          } else {
                            notify(
                              "No se pudo abrir la impresión. Revisa la mini impresora.",
                              "error",
                            );
                          }
                        });
                      }}
                    />
                  ))}
              </div>
            </section>
          ))}
        </div>
      </main>

      <footer className="kitchen-footer">
        <span>
          <span className="live-dot" /> Turno activo · {chefName}
        </span>
        <span>DomiTacos · Cocina display v2.0</span>
        <span className="kitchen-footer__hint">
          <Bell size={13} /> Los pedidos nuevos suenan y aparecen en la campanita
        </span>
      </footer>
    </div>
  );
}

function KitchenCard({
  order,
  now,
  onAdvance,
  onPrint,
}: {
  order: Order;
  now: number;
  onAdvance: () => void;
  onPrint: () => void;
}) {
  const elapsed = Math.max(0, Math.floor((now - order.createdAt) / 60_000));
  const tone = elapsed >= 20 ? "late" : elapsed >= 12 ? "warn" : "fresh";
  const itemCount = orderItemsCount(order);
  const notes = order.items.filter((item) => item.notes);
  const dineIn = order.serviceType === "dine_in";
  const awaitingWhatsapp = needsWhatsappConfirmationBeforeKitchen(order);
  const actionLabel =
    order.status === "ready"
      ? "Esperando domiciliario"
      : "Marcar como listo";
  const actionIcon =
    order.status === "ready" ? (
      <Bike size={16} />
    ) : (
      <Check size={16} />
    );

  return (
    <article
      id={`kds-${order.id}`}
      className={`kds-card kds-card--${order.status === "ready" ? "ready" : "pending"} ${dineIn ? "kds-card--table" : ""} ${awaitingWhatsapp ? "kds-card--blocked" : ""}`}
    >
      {dineIn && (
        <div className="kds-table-banner">
          <span className="kds-table-banner__number">{order.tableNumber}</span>
          <span className="kds-table-banner__copy">
            <small>Servir en</small>
            <strong>Mesa {order.tableNumber} · {order.tableZone}</strong>
          </span>
          <UtensilsCrossed size={17} />
        </div>
      )}
      <div className="kds-card__head">
        <div>
          <span className="kds-card__code">{order.code}</span>
          <span className="kds-card__count">{itemCount} ítems</span>
        </div>
        <span className={`kds-timer kds-timer--${tone}`}>
          <Clock3 size={13} />
          {elapsed} min
        </span>
      </div>

      <div className="kds-card__meta">
        <span>{dineIn ? `Mesa ${order.tableNumber} · ${order.tableZone}` : "Domicilio"}</span>
        <span>{formatClock(order.createdAt)}</span>
        {order.status === "ready" && (
          <span className="kds-card__ready">{dineIn ? "Listo · servir" : "Listo · recoger"}</span>
        )}
      </div>

      {awaitingWhatsapp && (
        <div className="kds-whatsapp-block">
          <MessageCircle size={14} />
          <span>
            <strong>Esperando confirmación de WhatsApp</strong>
            <small>
              El equipo debe validar el mensaje del cliente antes de preparar.
            </small>
          </span>
        </div>
      )}

      <div className="kds-items">
        {order.items.map((item) => (
          <div className="kds-item" key={`${item.productId}-${item.notes}`}>
            <span className="kds-item__qty">{item.quantity}×</span>
            <div>
              <strong>{item.name}</strong>
              {item.notes && (
                <small>
                  <MessageCircle size={11} />
                  {item.notes}
                </small>
              )}
            </div>
          </div>
        ))}
      </div>

      {notes.length > 1 && (
        <div className="kds-notes-flag">
          <MessageCircle size={13} />
          {notes.length} observaciones en esta comanda
        </div>
      )}

      <div className="kds-card__foot">
        <div className="kds-card__actions-mini">
          <button
            type="button"
            onClick={onPrint}
            aria-label={`Imprimir comanda ${order.code}`}
            title="Imprimir comanda en mini impresora"
          >
            <Printer size={14} />
          </button>
        </div>
        {dineIn ? (
          <div className="kds-action kds-action--pending kds-readonly-action">
            {awaitingWhatsapp
              ? "Esperando WhatsApp"
              : order.status === "ready"
                ? "Lista · la sirve el mesero"
                : "Comanda de mesa · el mesero la sirve"}
            {awaitingWhatsapp ? (
              <MessageCircle size={16} />
            ) : order.status === "ready" ? (
              <HandPlatter size={16} />
            ) : (
              <UtensilsCrossed size={16} />
            )}
          </div>
        ) : (
          <button
            type="button"
            className={`kds-action kds-action--${order.status}`}
            onClick={onAdvance}
            disabled={order.status === "ready" || awaitingWhatsapp}
          >
            {awaitingWhatsapp ? "Esperando WhatsApp" : actionLabel}
            {awaitingWhatsapp ? <MessageCircle size={16} /> : actionIcon}
          </button>
        )}
      </div>
    </article>
  );
}
