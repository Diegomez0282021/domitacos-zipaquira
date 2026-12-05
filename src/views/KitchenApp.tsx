import { useEffect, useMemo, useState } from "react";
import {
  Bell,
  Bike,
  Check,
  ChefHat,
  Clock3,
  Flame,
  HandPlatter,
  MessageCircle,
  Pause,
  Play,
  Printer,
  Timer,
  UtensilsCrossed,
  Volume2,
  Wifi,
} from "lucide-react";
import { useApp } from "../store";
import { Avatar, Brand, RoleSwitcher, useToast } from "../components/UI";
import type { Order } from "../types";
import { formatClock, minutesAgo, money, orderItemsCount } from "../lib";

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

const groupedLabel = (order: Order) =>
  order.status === "ready"
    ? order.serviceType === "dine_in"
      ? "listo · servir"
      : "listo · recoger"
    : "por preparar";

export default function KitchenApp() {
  const { state, updateOrderStatus } = useApp();
  const { notify } = useToast();
  const [now, setNow] = useState(Date.now());
  const [mobileColumn, setMobileColumn] = useState<KitchenColumn>("pending");
  const [soundOn, setSoundOn] = useState(true);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  const kitchenOrders = useMemo(
    () => state.orders.filter((order) => ["pending", "preparing", "ready"].includes(order.status)),
    [state.orders],
  );

  const grouped = {
    pending: kitchenOrders.filter(
      (order) => order.status === "pending" || order.status === "preparing",
    ),
    ready: kitchenOrders.filter((order) => order.status === "ready"),
  };

  const dineInOrders = kitchenOrders
    .filter((order) => order.serviceType === "dine_in")
    .sort((a, b) => (a.tableNumber ?? 0) - (b.tableNumber ?? 0));

  const pendingItems = grouped.pending.reduce(
    (sum, order) => sum + orderItemsCount(order),
    0,
  );
  const oldest = [...grouped.pending].sort((a, b) => a.createdAt - b.createdAt)[0];

  const advance = (order: Order) => {
    if (order.status !== "ready") {
      updateOrderStatus(order.id, "ready");
      notify(
        order.serviceType === "dine_in"
          ? `${order.code} lista. El mesero la sirve en la mesa ${order.tableNumber}`
          : `${order.code} está listo para recoger`,
      );
    }
  };

  const moveBack = (order: Order) => {
    if (order.status === "ready") {
      updateOrderStatus(order.id, "pending");
      notify(`${order.code} volvió a pendientes`, "info");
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
            Cocina Zipaquirá
          </span>
          <span className="kitchen-clock">{formatClock(now)}</span>
        </div>

        <div className="kitchen-topbar__actions">
          <button
            type="button"
            className={`kitchen-sound ${soundOn ? "is-on" : ""}`}
            onClick={() => {
              setSoundOn((value) => !value);
              notify(soundOn ? "Sonido silenciado" : "Sonido activado", "info");
            }}
            aria-label="Alternar sonido"
          >
            <Volume2 size={17} />
          </button>
          <RoleSwitcher />
          <div className="kitchen-user">
            <Avatar name="Beto Domínguez" size="sm" tone="green" />
            <span>
              <strong>Beto</strong>
              <small>Taquero</small>
            </span>
          </div>
        </div>
      </header>

      <main className="kitchen-content">
        <div className="kitchen-head">
          <div>
            <span className="eyebrow eyebrow--small kitchen-eyebrow">
              <span className="eyebrow__line" />
              Servicio en vivo
            </span>
            <h1>Cocina en <em>movimiento</em></h1>
            <p>Arrastra el ritmo: cada pedido cuenta con su tiempo desde que entró.</p>
          </div>
          <div className="kitchen-head__actions">
            <button type="button" className="kitchen-tool" onClick={() => notify("Turno de cocina enviado a impresión", "info")}>
              <Printer size={16} />
              Imprimir turno
            </button>
            <button
              type="button"
              className={`kitchen-tool kitchen-tool--accent ${paused ? "is-paused" : ""}`}
              onClick={() => {
                setPaused((value) => !value);
                notify(paused ? "Cocina reanudada" : "Cocina pausada", "info");
              }}
            >
              {paused ? <Play size={16} /> : <Pause size={16} />}
              {paused ? "Reanudar" : "Pausar"}
            </button>
          </div>
        </div>

        <div className="kitchen-stats">
          <div className="kitchen-stat">
            <span className="kitchen-stat__icon kitchen-stat__icon--amber">
              <UtensilsCrossed size={18} />
            </span>
            <div>
              <small>Pedidos en cocina</small>
              <strong>{kitchenOrders.length}</strong>
            </div>
            <span className="kitchen-stat__trend">en vivo</span>
          </div>
          <div className="kitchen-stat">
            <span className="kitchen-stat__icon kitchen-stat__icon--red">
              <Flame size={18} />
            </span>
            <div>
              <small>Tacos por preparar</small>
              <strong>{pendingItems}</strong>
            </div>
            <span className="kitchen-stat__trend">{grouped.pending.length} comandas</span>
          </div>
          <div className="kitchen-stat">
            <span className="kitchen-stat__icon kitchen-stat__icon--green">
              <Timer size={18} />
            </span>
            <div>
              <small>Más antiguo</small>
              <strong>{oldest ? `${minutesAgo(oldest.createdAt)} min` : "—"}</strong>
            </div>
            <span className="kitchen-stat__trend">ritmo estable</span>
          </div>
          <div className="kitchen-connection">
            <Wifi size={16} />
            <span>
              <strong>Sistema sincronizado</strong>
              <small>Última actualización ahora</small>
            </span>
            <span className="live-dot" />
          </div>
        </div>

        <div className="kitchen-tables">
          <div className="kitchen-tables__head">
            <span className="kitchen-tables__icon"><UtensilsCrossed size={16} /></span>
            <div>
              <strong>Mesas activas</strong>
              <small>El mesero sirve las comandas de mesa</small>
            </div>
            <span className="kitchen-tables__count">{dineInOrders.length} en mesa</span>
          </div>
          <div className="kitchen-tables__list">
            {dineInOrders.length === 0 && (
              <span className="kitchen-tables__empty">No hay pedidos en mesa ahora mismo.</span>
            )}
            {dineInOrders.map((order) => (
              <div
                className={`kitchen-table-chip kitchen-table-chip--${order.status}`}
                key={order.id}
              >
                <span className="kitchen-table-chip__number">{order.tableNumber}</span>
                <span className="kitchen-table-chip__copy">
                  <strong>{order.code}</strong>
                  <small>{order.tableZone} · {groupedLabel(order)}</small>
                </span>
              </div>
            ))}
          </div>
        </div>

        {paused && (
          <div className="kitchen-paused">
            <Pause size={18} />
            <strong>Cocina en pausa.</strong>
            <span>Los pedidos nuevos seguirán entrando a la cola.</span>
            <button type="button" onClick={() => setPaused(false)}>Reanudar servicio</button>
          </div>
        )}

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
                      onBack={() => moveBack(order)}
                      onPrint={() => notify(`Comanda ${order.code} enviada a impresión`, "info")}
                      disabled={paused}
                    />
                  ))}
              </div>
            </section>
          ))}
        </div>
      </main>

      <footer className="kitchen-footer">
        <span>
          <span className="live-dot" /> Turno activo · Beto Domínguez
        </span>
        <span>DomiTacos · Cocina display v2.0</span>
        <span className="kitchen-footer__hint">
          <Bell size={13} /> Los pedidos nuevos suenan automáticamente
        </span>
      </footer>
    </div>
  );
}

function KitchenCard({
  order,
  now,
  onAdvance,
  onBack,
  onPrint,
  disabled,
}: {
  order: Order;
  now: number;
  onAdvance: () => void;
  onBack: () => void;
  onPrint: () => void;
  disabled: boolean;
}) {
  const elapsed = Math.max(0, Math.floor((now - order.createdAt) / 60_000));
  const tone = elapsed >= 20 ? "late" : elapsed >= 12 ? "warn" : "fresh";
  const itemCount = orderItemsCount(order);
  const notes = order.items.filter((item) => item.notes);
  const dineIn = order.serviceType === "dine_in";
  const actionLabel =
    order.status === "ready"
      ? dineIn
        ? "Esperando mesero"
        : "Esperando domiciliario"
      : "Marcar como listo";
  const actionIcon =
    order.status === "ready" ? (
      dineIn ? <HandPlatter size={16} /> : <Bike size={16} />
    ) : (
      <Check size={16} />
    );

  return (
    <article className={`kds-card kds-card--${order.status === "ready" ? "ready" : "pending"} ${dineIn ? "kds-card--table" : ""}`}>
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
            aria-label={`Imprimir ${order.code}`}
            title="Imprimir comanda"
          >
            <Printer size={14} />
          </button>
          {order.status !== "pending" && (
            <button
              type="button"
              onClick={onBack}
              disabled={disabled}
              aria-label="Regresar estado"
              title="Regresar estado"
            >
              <Play size={13} className="flip-icon" />
            </button>
          )}
        </div>
        <button
          type="button"
          className={`kds-action kds-action--${order.status}`}
          onClick={onAdvance}
          disabled={disabled || order.status === "ready"}
        >
          {actionLabel}
          {actionIcon}
        </button>
      </div>
    </article>
  );
}
