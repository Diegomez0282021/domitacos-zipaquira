import { useState } from "react";
import {
  Check,
  ChefHat,
  Clock3,
  HandPlatter,
  History,
  Maximize2,
  MessageCircle,
  Minimize2,
  Printer,
  UtensilsCrossed,
} from "lucide-react";
import type { Order } from "../types";
import type { WaiterKdsColumn } from "../lib/waiterBoard";
import { formatClock, money, orderItemsCount } from "../lib";
import { needsWhatsappConfirmationBeforeKitchen } from "../lib/orderActions";

const COLUMN_META: Array<{
  id: WaiterKdsColumn;
  title: string;
  helper: string;
  color: "gold" | "muted";
}> = [
  {
    id: "active",
    title: "Pedidos",
    helper: "Marca servido al entregar",
    color: "gold",
  },
  {
    id: "history",
    title: "Historial",
    helper: "Pedidos servidos",
    color: "muted",
  },
];

interface WaiterKdsBoardProps {
  active: Order[];
  history: Order[];
  now: number;
  focusMode: boolean;
  onToggleFocus: () => void;
  mobileTab: WaiterKdsColumn;
  onMobileTab: (tab: WaiterKdsColumn) => void;
  onServe: (order: Order) => Promise<boolean>;
  onPrint: (order: Order) => void;
}

export default function WaiterKdsBoard({
  active,
  history,
  now,
  focusMode,
  onToggleFocus,
  mobileTab,
  onMobileTab,
  onServe,
  onPrint,
}: WaiterKdsBoardProps) {
  const groups: Record<WaiterKdsColumn, Order[]> = {
    active,
    history,
  };

  return (
    <section
      className={`waiter-kds ${focusMode ? "waiter-kds--focus" : ""}`}
      aria-label="Pantalla de comandas del mesero"
    >
      <div className="waiter-kds__head">
        <div>
          <span className="eyebrow eyebrow--small">
            <span className="eyebrow__line" />
            Pantalla de comandas
          </span>
          <h2>
            Comandas en <em>vivo</em>
          </h2>
          <p>
            Solo comandas de mesa. Marca servido al entregar: desaparece de
            cocina y pasa automáticamente al historial.
          </p>
        </div>
        <div className="waiter-kds__head-actions">
          <span className="waiter-kds__summary">
            <strong>{active.length}</strong>{" "}
            {active.length === 1 ? "pedido activo" : "pedidos activos"} ·{" "}
            <strong>{history.length}</strong> servidas
          </span>
          <button
            type="button"
            className={`btn btn--outline btn--sm waiter-kds__focus-toggle ${
              focusMode ? "is-active" : ""
            }`}
            onClick={onToggleFocus}
            aria-pressed={focusMode}
          >
            {focusMode ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            {focusMode ? "Salir de pantalla" : "Solo comandas"}
          </button>
        </div>
      </div>

      <div
        className="kitchen-tabs waiter-kds__tabs"
        role="tablist"
        aria-label="Columnas de comandas"
      >
        {COLUMN_META.map((column) => (
          <button
            key={column.id}
            type="button"
            role="tab"
            aria-selected={mobileTab === column.id}
            className={mobileTab === column.id ? "is-active" : ""}
            onClick={() => onMobileTab(column.id)}
          >
            <span className={`kitchen-tab-dot kitchen-tab-dot--${column.color}`} />
            {column.title}
            <b>{groups[column.id].length}</b>
          </button>
        ))}
      </div>

      <div className="waiter-kds__board">
        {COLUMN_META.map((column) => {
          const orders = groups[column.id];
          const isHistory = column.id === "history";
          return (
            <section
              key={column.id}
              className={`kitchen-column waiter-kds__column waiter-kds__column--${column.id} ${
                mobileTab === column.id ? "is-mobile-active" : ""
              }`}
            >
              <div className="kitchen-column__head waiter-kds__column-head">
                <div>
                  <span
                    className={`kitchen-column__dot kitchen-column__dot--${column.color}`}
                  />
                  <h2>{column.title}</h2>
                  <span className="kitchen-column__count">{orders.length}</span>
                </div>
                <small>{column.helper}</small>
              </div>

              <div className="kitchen-cards waiter-kds__cards">
                {orders.length === 0 && (
                  <div className="kitchen-empty waiter-kds__empty">
                    <span>
                      {isHistory ? <History size={20} /> : <HandPlatter size={20} />}
                    </span>
                    <strong>
                      {isHistory
                        ? "Aún no hay pedidos servidos"
                        : "Sin pedidos en mesa"}
                    </strong>
                    <p>
                      {isHistory
                        ? "Al marcar servido un pedido se moverá a este historial."
                        : "Las comandas nuevas aparecerán aquí al enviarse a cocina."}
                    </p>
                  </div>
                )}

                {orders.map((order) => (
                  <WaiterComandaCard
                    key={order.id}
                    order={order}
                    mode={column.id}
                    now={now}
                    onServe={onServe}
                    onPrint={onPrint}
                  />
                ))}
              </div>

              {!isHistory && orders.length > 0 && (
                <div className="waiter-kds__legend">
                  <ChefHat size={13} />
                  El taquero prepara; tú solo marca servido al entregar la mesa.
                </div>
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}

function WaiterComandaCard({
  order,
  mode,
  now,
  onServe,
  onPrint,
}: {
  order: Order;
  mode: WaiterKdsColumn;
  now: number;
  onServe: (order: Order) => Promise<boolean>;
  onPrint: (order: Order) => void;
}) {
  const [busy, setBusy] = useState(false);
  const elapsed = Math.max(0, Math.floor((now - order.createdAt) / 60_000));
  const tone = elapsed >= 20 ? "late" : elapsed >= 12 ? "warn" : "fresh";
  const itemCount = orderItemsCount(order);
  const awaitingWhatsapp = needsWhatsappConfirmationBeforeKitchen(order);
  const notes = order.items.filter((item) => item.notes);
  const history = mode === "history";
  const ready = order.status === "ready";

  const handleServe = async () => {
    if (busy || awaitingWhatsapp) return;
    setBusy(true);
    try {
      await onServe(order);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      className={`kds-card waiter-comanda-card waiter-comanda-card--${mode} ${
        ready ? "kds-card--ready" : "kds-card--pending"
      } ${awaitingWhatsapp ? "kds-card--blocked" : ""}`}
      aria-busy={busy}
    >
      <div className="kds-table-banner">
        <span className="kds-table-banner__number">{order.tableNumber}</span>
        <span className="kds-table-banner__copy">
          <small>{history ? "Servida en" : "Servir en"}</small>
          <strong>
            Mesa {order.tableNumber} · {order.tableZone}
          </strong>
        </span>
        <UtensilsCrossed size={17} />
      </div>

      <div className="kds-card__head">
        <div>
          <span className="kds-card__code">{order.code}</span>
          <span className="kds-card__count">{itemCount} ítems</span>
        </div>
        {history ? (
          <span className="kds-timer kds-timer--fresh">
            <Check size={13} />
            {formatClock(order.updatedAt)}
          </span>
        ) : (
          <span className={`kds-timer kds-timer--${tone}`}>
            <Clock3 size={13} />
            {elapsed} min
          </span>
        )}
      </div>

      <div className="kds-card__meta">
        <span>
          Mesa {order.tableNumber} · {order.tableZone}
        </span>
        <span>{formatClock(order.createdAt)}</span>
        {!history && ready && (
          <span className="kds-card__ready">Lista · servir</span>
        )}
        {!history && !ready && !awaitingWhatsapp && (
          <span className="kds-card__inprogress">En cocina</span>
        )}
        {history && (
          <span className="kds-card__ready waiter-comanda-card__served">
            Servida
          </span>
        )}
      </div>

      {awaitingWhatsapp && !history && (
        <div className="kds-whatsapp-block">
          <MessageCircle size={14} />
          <span>
            <strong>Esperando confirmación de WhatsApp</strong>
            <small>Valida el mensaje en la mesa para poder servirla.</small>
          </span>
        </div>
      )}

      <div className="kds-items">
        {order.items.map((item, index) => (
          <div className="kds-item" key={`${item.productId}-${index}`}>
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

      <div className="waiter-comanda-card__meta-row">
        <span>
          <HandPlatter size={13} />
          {order.waiter ?? "Sin mesero asignado"}
        </span>
        <span>{money(order.total)}</span>
      </div>

      <div className="kds-card__foot waiter-comanda-card__foot">
        <div className="kds-card__actions-mini">
          <button
            type="button"
            onClick={() => onPrint(order)}
            aria-label={`Imprimir comanda ${order.code}`}
            title="Imprimir comanda en mini impresora"
          >
            <Printer size={14} />
          </button>
        </div>

        {!history && (
          <button
            type="button"
            className="kds-action kds-action--pending waiter-kds-action waiter-kds-action--serve"
            onClick={() => void handleServe()}
            disabled={busy || awaitingWhatsapp}
          >
            {busy
              ? "Guardando…"
              : awaitingWhatsapp
                ? "Esperando WhatsApp"
                : "Marcar como servido"}
            <HandPlatter size={16} />
          </button>
        )}

        {history && (
          <span className="waiter-comanda-card__history-note">
            <Check size={14} />
            Servida en mesa
          </span>
        )}
      </div>
    </article>
  );
}
