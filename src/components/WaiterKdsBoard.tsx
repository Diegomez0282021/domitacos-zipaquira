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
  Play,
  Printer,
  UtensilsCrossed,
} from "lucide-react";
import type { Order } from "../types";
import type { WaiterBoardColumn } from "../lib/waiterBoard";
import { formatClock, money, orderItemsCount } from "../lib";
import { needsWhatsappConfirmationBeforeKitchen } from "../lib/orderActions";

const COLUMN_META: Array<{
  id: WaiterBoardColumn;
  title: string;
  helper: string;
  color: "gold" | "green" | "muted";
}> = [
  {
    id: "pending",
    title: "Pendientes",
    helper: "Por preparar en cocina",
    color: "gold",
  },
  {
    id: "ready",
    title: "Listos para servir",
    helper: "Sirve en mesa",
    color: "green",
  },
  {
    id: "history",
    title: "Historial",
    helper: "Pedidos servidos",
    color: "muted",
  },
];

interface WaiterKdsBoardProps {
  pending: Order[];
  ready: Order[];
  history: Order[];
  now: number;
  focusMode: boolean;
  onToggleFocus: () => void;
  mobileTab: WaiterBoardColumn;
  onMobileTab: (tab: WaiterBoardColumn) => void;
  onServe: (order: Order) => Promise<boolean>;
  onMarkReady: (order: Order) => Promise<boolean>;
  onReturnToKitchen: (order: Order) => Promise<boolean>;
  onPrint: (order: Order) => void;
}

export default function WaiterKdsBoard({
  pending,
  ready,
  history,
  now,
  focusMode,
  onToggleFocus,
  mobileTab,
  onMobileTab,
  onServe,
  onMarkReady,
  onReturnToKitchen,
  onPrint,
}: WaiterKdsBoardProps) {
  const groups: Record<WaiterBoardColumn, Order[]> = {
    pending,
    ready,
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
            Solo comandas de mesa. Al servir en mesa desaparecen de cocina y
            pasan automáticamente al historial.
          </p>
        </div>
        <div className="waiter-kds__head-actions">
          <span className="waiter-kds__summary">
            <strong>{pending.length}</strong> en cocina ·{" "}
            <strong>{ready.length}</strong> por servir ·{" "}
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
            {column.id === "history" ? "Historial" : column.title}
            <b>{groups[column.id].length}</b>
          </button>
        ))}
      </div>

      <div className="waiter-kds__board">
        {COLUMN_META.map((column) => {
          const orders = groups[column.id];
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
                      {column.id === "pending" ? (
                        <ChefHat size={20} />
                      ) : column.id === "ready" ? (
                        <HandPlatter size={20} />
                      ) : (
                        <History size={20} />
                      )}
                    </span>
                    <strong>
                      {column.id === "pending"
                        ? "Sin comandas en cocina"
                        : column.id === "ready"
                          ? "Nada esperando para servir"
                          : "Aún no hay pedidos servidos"}
                    </strong>
                    <p>
                      {column.id === "pending"
                        ? "Las comandas nuevas aparecerán aquí al enviarse a cocina."
                        : column.id === "ready"
                          ? "Cuando el taquero marque una comanda como lista, aparecerá aquí."
                          : "Al servir una comanda en mesa se moverá a este historial."}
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
                    onMarkReady={onMarkReady}
                    onReturnToKitchen={onReturnToKitchen}
                    onPrint={onPrint}
                  />
                ))}
              </div>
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
  onMarkReady,
  onReturnToKitchen,
  onPrint,
}: {
  order: Order;
  mode: WaiterBoardColumn;
  now: number;
  onServe: (order: Order) => Promise<boolean>;
  onMarkReady: (order: Order) => Promise<boolean>;
  onReturnToKitchen: (order: Order) => Promise<boolean>;
  onPrint: (order: Order) => void;
}) {
  const [busy, setBusy] = useState(false);
  const elapsed = Math.max(0, Math.floor((now - order.createdAt) / 60_000));
  const tone = elapsed >= 20 ? "late" : elapsed >= 12 ? "warn" : "fresh";
  const itemCount = orderItemsCount(order);
  const awaitingWhatsapp = needsWhatsappConfirmationBeforeKitchen(order);
  const notes = order.items.filter((item) => item.notes);
  const history = mode === "history";

  const run = async (action: () => Promise<boolean>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      className={`kds-card waiter-comanda-card waiter-comanda-card--${mode} ${
        order.status === "ready" ? "kds-card--ready" : "kds-card--pending"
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
        {mode === "ready" && (
          <span className="kds-card__ready">Lista · servir</span>
        )}
        {history && (
          <span className="kds-card__ready waiter-comanda-card__served">
            Servida
          </span>
        )}
      </div>

      {awaitingWhatsapp && mode === "pending" && (
        <div className="kds-whatsapp-block">
          <MessageCircle size={14} />
          <span>
            <strong>Esperando confirmación de WhatsApp</strong>
            <small>Valida el mensaje en la mesa para poder prepararla.</small>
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
          {mode === "ready" && (
            <button
              type="button"
              onClick={() => void run(() => onReturnToKitchen(order))}
              disabled={busy}
              aria-label={`Devolver ${order.code} a cocina`}
              title="Devolver a cocina"
            >
              <Play size={13} className="flip-icon" />
            </button>
          )}
        </div>

        {mode === "pending" && !awaitingWhatsapp && (
          <button
            type="button"
            className="kds-action kds-action--pending waiter-kds-action"
            onClick={() => void run(() => onMarkReady(order))}
            disabled={busy}
          >
            {busy ? "Actualizando…" : "Marcar como listo"}
            <Check size={16} />
          </button>
        )}

        {mode === "pending" && awaitingWhatsapp && (
          <button type="button" className="kds-action kds-action--pending" disabled>
            Esperando WhatsApp
            <MessageCircle size={16} />
          </button>
        )}

        {mode === "ready" && (
          <button
            type="button"
            className="kds-action kds-action--pending waiter-kds-action waiter-kds-action--serve"
            onClick={() => void run(() => onServe(order))}
            disabled={busy}
          >
            {busy ? "Sirviendo…" : `Servir en mesa ${order.tableNumber}`}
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
