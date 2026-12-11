import { useEffect, useMemo, useState } from "react";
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
} from "lucide-react";
import { useApp } from "../store";
import { Avatar, Brand, RoleSwitcher, useToast } from "../components/UI";
import type { Order } from "../types";
import { formatClock, money, orderItemsCount } from "../lib";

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

export default function KitchenApp() {
  const { state, storeInfo, staffSession, updateOrderStatus } = useApp();
  const { notify } = useToast();
  const [now, setNow] = useState(Date.now());
  const [mobileColumn, setMobileColumn] = useState<KitchenColumn>("pending");
  const [soundOn, setSoundOn] = useState(true);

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

  const advance = (order: Order) => {
    if (order.status !== "ready") {
      void updateOrderStatus(order.id, "ready");
      notify(
        order.serviceType === "dine_in"
          ? `${order.code} lista. El mesero la sirve en la mesa ${order.tableNumber}`
          : `${order.code} está listo para recoger`,
      );
    }
  };

  const moveBack = (order: Order) => {
    if (order.status === "ready") {
      void updateOrderStatus(order.id, "pending");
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
            <Avatar name={chefName} size="sm" tone="green" />
            <span>
              <strong>{chefName.split(" ")[0]}</strong>
              <small>{chef?.role ?? "Taquero"}</small>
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
            <p>Comandas en orden de llegada. Marca cada una al terminar.</p>
          </div>
          <div className="kitchen-head__actions">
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
                      onBack={() => moveBack(order)}
                      onPrint={() => {
                        void import("../lib/pdf")
                          .then(({ downloadKitchenOrderPdf }) => {
                            downloadKitchenOrderPdf(order, storeInfo);
                            notify(
                              `PDF de la comanda ${order.code} generado. Imprímelo cuando quieras.`,
                              "info",
                            );
                          })
                          .catch(() => {
                            notify("No se pudo generar el PDF de la comanda.", "error");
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
}: {
  order: Order;
  now: number;
  onAdvance: () => void;
  onBack: () => void;
  onPrint: () => void;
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
            aria-label={`Generar PDF de ${order.code}`}
            title="Generar PDF de la comanda"
          >
            <Printer size={14} />
          </button>
          {order.status !== "pending" && (
            <button
              type="button"
              onClick={onBack}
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
          disabled={order.status === "ready"}
        >
          {actionLabel}
          {actionIcon}
        </button>
      </div>
    </article>
  );
}
