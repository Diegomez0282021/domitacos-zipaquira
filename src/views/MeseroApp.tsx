import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Bell,
  Check,
  ChefHat,
  ClipboardList,
  Clock3,
  HandPlatter,
  Info,
  MessageCircle,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useApp } from "../store";
import {
  Avatar,
  Brand,
  Modal,
  RoleSwitcher,
  StatusBadge,
  useToast,
} from "../components/UI";
import { TABLES, WAITER_NAME, type TableSpot } from "../data";
import type {
  Category,
  Order,
  PaymentMethod,
  StaffStatus,
  TableZone,
} from "../types";
import {
  formatClock,
  minutesAgo,
  money,
  orderItemsCount,
  PAYMENT_LABELS,
  PAYMENT_METHODS,
  tablePaymentSummary,
  timeAgo,
  type TablePaymentSummary,
} from "../lib";
import {
  isWhatsappConfirmationVerified,
} from "../lib/whatsappConfirmation";
import { needsWhatsappConfirmationBeforeKitchen } from "../lib/orderActions";
import { staffShiftLabel } from "../lib/staffManagement";
import { createIdempotencyKey } from "../lib/orderIdempotency";

const ZONES: TableZone[] = ["Salón", "Terraza", "Barra"];

const CATEGORIES: Array<"Todas" | Category> = [
  "Todas",
  "Tacos",
  "Especiales",
  "Para compartir",
  "Bebidas",
];

interface TableGroup {
  table: TableSpot;
  orders: Order[];
  active: Order[];
  ready: Order[];
  served: Order[];
  bill: TablePaymentSummary;
  state: "free" | "cooking" | "ready" | "served";
}

const tableStateLabel = (group: TableGroup) => {
  if (group.state === "free") return "Libre";
  if (group.state === "ready") return "Listo para servir";
  if (group.state === "served") return "Por liberar";
  return "En cocina";
};

export default function MeseroApp() {
  const {
    state,
    storeInfo,
    staffSession,
    canConfirmOrderWhatsApp,
    updateOrderStatus,
    confirmOrderWhatsApp,
    releaseTable,
    payTable,
    reopenTable,
  } = useApp();
  const { notify } = useToast();
  const [now, setNow] = useState(Date.now());
  const [tableOpen, setTableOpen] = useState<number | null>(null);
  const [composer, setComposer] = useState<{
    tableNumber: number;
    round: boolean;
  } | null>(null);

  const currentStaff = useMemo(() => {
    if (!staffSession) return undefined;
    return (
      state.staff.find((member) => member.profileId === staffSession.id) ??
      state.staff.find(
        (member) =>
          member.role === "Mesero" &&
          member.name.trim().toLocaleLowerCase() ===
            staffSession.fullName.trim().toLocaleLowerCase(),
      )
    );
  }, [staffSession, state.staff]);
  const waiterName = currentStaff?.name ?? staffSession?.fullName ?? WAITER_NAME;
  const waiterStatus = currentStaff?.status;
  const waiterStatusLabels: Record<StaffStatus, string> = {
    active: "En turno",
    break: "En descanso",
    off: "Fuera de turno",
  };
  const waiterStatusLabel = staffSession
    ? waiterStatus
      ? waiterStatusLabels[waiterStatus]
      : "Estado sin vincular"
    : waiterStatusLabels.active;
  const waiterStatusTone = staffSession ? waiterStatus ?? "unlinked" : "active";

  const goHome = () => {
    setTableOpen(null);
    setComposer(null);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  const tableGroups = useMemo<TableGroup[]>(
    () =>
      TABLES.map((table) => {
        const orders = state.orders.filter(
          (order) =>
            order.serviceType === "dine_in" &&
            order.tableNumber === table.number &&
            !order.tableReleasedAt,
        );
        const active = orders.filter((order) => order.status !== "delivered");
        const ready = orders.filter((order) => order.status === "ready");
        const served = orders.filter((order) => order.status === "delivered");
        const bill = tablePaymentSummary(orders);
        const groupState: TableGroup["state"] =
          orders.length === 0
            ? "free"
            : ready.length > 0
              ? "ready"
              : active.length > 0
                ? "cooking"
                : "served";
        return {
          table,
          orders,
          active,
          ready,
          served,
          bill,
          state: groupState,
        };
      }),
    [state.orders],
  );

  const readyOrders = useMemo(
    () =>
      state.orders
        .filter(
          (order) =>
            order.serviceType === "dine_in" &&
            order.status === "ready" &&
            !order.tableReleasedAt,
        )
        .sort((a, b) => a.updatedAt - b.updatedAt),
    [state.orders],
  );

  const occupiedTables = tableGroups.filter((group) => group.orders.length > 0);
  const unpaidTables = occupiedTables.filter((group) => group.bill.dueTotal > 0);
  const paidTables = occupiedTables.filter(
    (group) => group.orders.length > 0 && group.bill.dueTotal === 0,
  );
  const freeTables = TABLES.length - occupiedTables.length;
  const kitchenCount = state.orders.filter(
    (order) =>
      order.serviceType === "dine_in" &&
      (order.status === "pending" || order.status === "preparing"),
  ).length;
  const servedCount = state.orders.filter(
    (order) => order.serviceType === "dine_in" && order.status === "delivered",
  ).length;

  const selectedGroup =
    tableOpen === null
      ? null
      : (tableGroups.find((group) => group.table.number === tableOpen) ?? null);

  const serve = (order: Order) => {
    void updateOrderStatus(order.id, "delivered");
    notify(
      `Mesa ${order.tableNumber} · ${order.code} servida. ¡Buen provecho!`,
    );
  };

  const markReady = (order: Order) => {
    void updateOrderStatus(order.id, "ready").then((ok) => {
      if (ok) {
        notify(`Mesa ${order.tableNumber} · ${order.code} lista para servir.`);
      }
    });
  };

  const returnToKitchen = (order: Order) => {
    void updateOrderStatus(order.id, "pending").then((ok) => {
      if (ok) {
        notify(
          `Mesa ${order.tableNumber} · ${order.code} devuelta a cocina.`,
          "info",
        );
      }
    });
  };

  const confirmWhatsApp = async (orderId: string) => {
    try {
      await confirmOrderWhatsApp(orderId);
      notify("Validación de WhatsApp registrada", "success");
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "No se pudo registrar la validación. Inténtalo de nuevo.",
        "error",
      );
    }
  };

  const release = async (tableNumber: number) => {
    if (await releaseTable(tableNumber)) {
      notify(`Mesa ${tableNumber} libre. Lista para un nuevo pedido.`);
      setTableOpen(null);
    } else {
      const group = tableGroups.find((item) => item.table.number === tableNumber);
      if (group && group.bill.dueTotal > 0) {
        notify(
          `La mesa ${tableNumber} tiene ${money(group.bill.dueTotal)} por cobrar`,
          "error",
        );
      } else {
        notify("Aún hay comandas sin servir en esta mesa", "error");
      }
    }
  };

  const pay = async (tableNumber: number, method: PaymentMethod) => {
    const amount = await payTable(tableNumber, method);
    if (amount > 0) {
      notify(
        `Mesa ${tableNumber} cobrada: ${money(amount)} · ${PAYMENT_LABELS[method]}`,
      );
    } else {
      notify("Esta mesa ya está pagada", "info");
    }
  };

  const reopen = async (tableNumber: number) => {
    if (await reopenTable(tableNumber)) {
      notify(`Cuenta de la mesa ${tableNumber} reabierta`, "info");
    }
  };

  const openComposer = (tableNumber: number, round: boolean) => {
    setTableOpen(null);
    setComposer({ tableNumber, round });
  };

  return (
    <div className="waiter-app">
      <header className="waiter-topbar">
        <div className="waiter-topbar__brand">
          <button type="button" className="brand-button" onClick={goHome} aria-label="Ir al inicio">
            <Brand />
          </button>
          <span className="waiter-mode">
            <HandPlatter size={13} />
            Modo mesero
          </span>
        </div>

        <div className="waiter-topbar__center">
          <span className="waiter-live">
            <span className="live-dot" />
            Salón {storeInfo.name}
          </span>
          <span className="waiter-clock">{formatClock(now)}</span>
        </div>

        <div className="waiter-topbar__right">
          <span className={`waiter-online waiter-online--${waiterStatusTone}`} role="status" aria-live="polite">
            <span className={`waiter-status-dot waiter-status-dot--${waiterStatusTone}`} />
            {waiterStatusLabel}
          </span>
          <RoleSwitcher />
          <button
            type="button"
            className="icon-button icon-button--soft"
            aria-label="Notificaciones"
            onClick={() =>
              notify(
                readyOrders.length
                  ? `${readyOrders.length} comanda${readyOrders.length === 1 ? "" : "s"} lista${readyOrders.length === 1 ? "" : "s"} para servir`
                  : "No tienes comandas listas por ahora",
                readyOrders.length ? "success" : "info",
              )
            }
          >
            <Bell size={17} />
          </button>
          <div className="waiter-user">
            <Avatar name={waiterName} size="sm" tone="green" />
            <span>
              <strong>{waiterName.split(" ")[0]}</strong>
              <small>Mesero</small>
            </span>
          </div>
        </div>
      </header>

      <main className="waiter-content">
        <div className="waiter-head">
          <div>
            <span className="eyebrow eyebrow--small">
              <span className="eyebrow__line" />
              Servicio en salón
            </span>
            <h1>
              Tu salón, en <em>orden</em>
            </h1>
            <p>
              Toma la comanda, envíala a cocina y sirve solo cuando esté lista.
              La mesa no se reasigna hasta que la liberes.
            </p>
          </div>

          <div className="waiter-shift">
            <span className="waiter-shift__icon">
              <HandPlatter size={18} />
            </span>
            <span>
              <small>Tu turno</small>
              <strong>{staffShiftLabel(currentStaff?.shift)}</strong>
            </span>
            <small className={`waiter-shift__status waiter-shift__status--${waiterStatusTone}`}>
              {waiterStatusLabel}
            </small>
          </div>
        </div>

        <div className="waiter-stats">
          <div className="waiter-stat">
            <span className="waiter-stat__icon waiter-stat__icon--red">
              <Users size={19} />
            </span>
            <div>
              <small>Mesas ocupadas</small>
              <strong>
                {occupiedTables.length}
                <em>/{TABLES.length}</em>
              </strong>
            </div>
            <span className="waiter-stat__foot">{freeTables} libres</span>
          </div>
          <div className="waiter-stat">
            <span className="waiter-stat__icon waiter-stat__icon--green">
              <HandPlatter size={19} />
            </span>
            <div>
              <small>Listos para servir</small>
              <strong>{readyOrders.length}</strong>
            </div>
            <span className="waiter-stat__foot">
              {readyOrders.length ? "sirve ahora" : "todo al día"}
            </span>
          </div>
          <div className="waiter-stat">
            <span className="waiter-stat__icon waiter-stat__icon--orange">
              <ChefHat size={19} />
            </span>
            <div>
              <small>Comandas en cocina</small>
              <strong>{kitchenCount}</strong>
            </div>
            <span className="waiter-stat__foot">pendientes por preparar</span>
          </div>
          <div className="waiter-stat">
            <span className="waiter-stat__icon waiter-stat__icon--blue">
              <Wallet size={19} />
            </span>
            <div>
              <small>Mesas por cobrar</small>
              <strong>{unpaidTables.length}</strong>
            </div>
            <span className="waiter-stat__foot">
              {paidTables.length} {paidTables.length === 1 ? "pagada" : "pagadas"}
            </span>
          </div>
        </div>

        <div className="waiter-layout">
          <div className="waiter-main">
            <section className="waiter-section waiter-section--ready">
              <div className="waiter-section__head">
                <div>
                  <span className="waiter-section__eyebrow">
                    <span className="live-dot" /> Prioridad ahora
                  </span>
                  <h2>Listos para servir</h2>
                </div>
                <span className="waiter-section__count">
                  {readyOrders.length}{" "}
                  {readyOrders.length === 1 ? "comanda" : "comandas"}
                </span>
              </div>

              {readyOrders.length ? (
                <div className="waiter-ready-grid">
                  {readyOrders.map((order) => (
                    <ReadyOrderCard
                      key={order.id}
                      order={order}
                      onServe={() => serve(order)}
                    />
                  ))}
                </div>
              ) : (
                <div className="waiter-empty">
                  <span>
                    <HandPlatter size={22} />
                  </span>
                  <div>
                    <strong>Sin platos esperando</strong>
                    <p>
                      Cuando cocina marque una comanda como lista, aparecerá aquí
                      para que la sirvas.
                    </p>
                  </div>
                </div>
              )}
            </section>

            <section className="waiter-section">
              <div className="waiter-section__head">
                <div>
                  <span className="waiter-section__eyebrow">
                    <Users size={13} /> Mapa del salón
                  </span>
                  <h2>Mesas</h2>
                </div>
                <div className="waiter-legend">
                  <span><i className="waiter-dot waiter-dot--free" /> Libre</span>
                  <span><i className="waiter-dot waiter-dot--cooking" /> En cocina</span>
                  <span><i className="waiter-dot waiter-dot--ready" /> Listo</span>
                  <span><i className="waiter-dot waiter-dot--served" /> Por liberar</span>
                </div>
              </div>

              <div className="waiter-zones">
                {ZONES.map((zone) => {
                  const zoneGroups = tableGroups.filter(
                    (group) => group.table.zone === zone,
                  );
                  return (
                    <div className="waiter-zone" key={zone}>
                      <div className="waiter-zone__head">
                        <strong>{zone}</strong>
                        <small>
                          {zoneGroups.filter((group) => group.orders.length > 0).length}
                          /{zoneGroups.length} ocupadas
                        </small>
                      </div>
                      <div className="waiter-table-grid">
                        {zoneGroups.map((group) => (
                          <button
                            type="button"
                            key={group.table.number}
                            className={`waiter-table waiter-table--${group.state}`}
                            onClick={() => setTableOpen(group.table.number)}
                          >
                            <span className="waiter-table__top">
                              <span className="waiter-table__number">
                                {group.table.number}
                              </span>
                              <span className="waiter-table__seats">
                                <Users size={11} />
                                {group.table.seats}
                              </span>
                            </span>
                            <span className="waiter-table__state">
                              {tableStateLabel(group)}
                            </span>
                            <span className="waiter-table__meta">
                              {group.orders.length
                                ? `${group.orders.length} comanda${group.orders.length === 1 ? "" : "s"} · ${
                                    group.ready.length
                                      ? `${group.ready.length} lista${group.ready.length === 1 ? "" : "s"}`
                                      : "en cocina"
                                  }`
                                : "Toca para tomar pedido"}
                            </span>
                            {group.orders.length > 0 && (
                              <span
                                className={`waiter-table__bill ${
                                  group.bill.dueTotal === 0 ? "is-paid" : ""
                                }`}
                              >
                                {group.bill.dueTotal > 0
                                  ? `${money(group.bill.dueTotal)} por cobrar`
                                  : "Pagada"}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          <aside className="waiter-side">
            <div className="waiter-turn">
              <div className="waiter-turn__head">
                <span className="eyebrow eyebrow--small">Tu turno</span>
                <span className={`waiter-online waiter-online--${waiterStatusTone}`} role="status" aria-live="polite">
                  <span className={`waiter-status-dot waiter-status-dot--${waiterStatusTone}`} />
                  {waiterStatusLabel}
                </span>
              </div>
              <div className="waiter-turn__person">
                <Avatar name={waiterName} tone="green" />
                <div>
                  <strong>{waiterName}</strong>
                  <small>Mesero · Salón y terraza</small>
                </div>
              </div>
              <div className="waiter-turn__metrics">
                <div>
                  <strong>{occupiedTables.length}</strong>
                  <small>Mesas</small>
                </div>
                <div>
                  <strong>{readyOrders.length}</strong>
                  <small>Por servir</small>
                </div>
                <div>
                  <strong>{servedCount}</strong>
                  <small>Servidas</small>
                </div>
              </div>
              <div className="waiter-turn__meter">
                <div>
                  <span>{staffShiftLabel(currentStaff?.shift)}</span>
                  <strong>{waiterStatusLabel}</strong>
                </div>
              </div>
            </div>

            <div className="waiter-bills waiter-bills--due">
              <div className="waiter-bills__head">
                <strong>Cuentas por cobrar</strong>
                <span>{unpaidTables.length}</span>
              </div>
              {unpaidTables.length ? (
                <div className="waiter-bills__list">
                  {unpaidTables.map((group) => (
                    <button
                      type="button"
                      key={group.table.number}
                      onClick={() => setTableOpen(group.table.number)}
                    >
                      <span className={`waiter-bills__table waiter-bills__table--${group.state}`}>
                        {group.table.number}
                      </span>
                      <span className="waiter-bills__copy">
                        <strong>Mesa {group.table.number}</strong>
                        <small>
                          {group.orders.length} comanda
                          {group.orders.length === 1 ? "" : "s"} ·{" "}
                          {tableStateLabel(group).toLowerCase()}
                        </small>
                      </span>
                      <span className="waiter-bills__total">
                        {money(group.bill.dueTotal)}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="waiter-bills__empty">No hay cuentas pendientes.</p>
              )}
            </div>

            <div className="waiter-bills waiter-bills--paid">
              <div className="waiter-bills__head">
                <strong>Cuentas pagadas</strong>
                <span>{paidTables.length}</span>
              </div>
              {paidTables.length ? (
                <div className="waiter-bills__list">
                  {paidTables.map((group) => (
                    <button
                      type="button"
                      key={group.table.number}
                      onClick={() => setTableOpen(group.table.number)}
                    >
                      <span className="waiter-bills__table waiter-bills__table--paid">
                        {group.table.number}
                      </span>
                      <span className="waiter-bills__copy">
                        <strong>Mesa {group.table.number}</strong>
                        <small>
                          {PAYMENT_LABELS[group.bill.paidMethod ?? "cash"]}
                          {group.bill.lastPaidAt
                            ? ` · ${formatClock(group.bill.lastPaidAt)}`
                            : ""}
                        </small>
                      </span>
                      <span className="waiter-bills__paid">Pagada</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="waiter-bills__empty">Aún no hay mesas pagadas.</p>
              )}
            </div>

            <div className="waiter-checklist">
              <div className="waiter-checklist__head">
                <span>Flujo sin errores</span>
                <ClipboardList size={15} />
              </div>
              <ol>
                <li className={occupiedTables.length ? "is-active" : ""}>
                  <span>1</span>
                  <div>
                    <strong>Toma la comanda</strong>
                    <small>Mesa, productos y notas</small>
                  </div>
                </li>
                <li className={kitchenCount ? "is-active" : ""}>
                  <span>2</span>
                  <div>
                    <strong>Cocina la prepara</strong>
                    <small>El taquero la marca como lista</small>
                  </div>
                </li>
                <li className={readyOrders.length ? "is-active" : ""}>
                  <span>3</span>
                  <div>
                    <strong>Sirve en la mesa</strong>
                    <small>Solo el mesero confirma el servicio</small>
                  </div>
                </li>
                <li>
                  <span>4</span>
                  <div>
                    <strong>Libera la mesa</strong>
                    <small>Cuando todo esté servido</small>
                  </div>
                </li>
              </ol>
              <p className="waiter-checklist__hint">
                <ShieldCheck size={13} />
                La mesa queda bloqueada hasta que la liberes.
              </p>
            </div>
          </aside>
        </div>
      </main>

      <footer className="waiter-footer">
        <span>
          <span className={`waiter-status-dot waiter-status-dot--${waiterStatusTone}`} />
          {waiterStatusLabel} · {waiterName}
        </span>
        <span>DomiTacos · Mesero v2.0</span>
        <span className="waiter-footer__hint">
          <Bell size={13} /> Las comandas listas aparecen arriba
        </span>
      </footer>

      {selectedGroup && (
        <TableDrawer
          group={selectedGroup}
          onClose={() => setTableOpen(null)}
          onServe={serve}
          onMarkReady={markReady}
          onReturnToKitchen={returnToKitchen}
          canConfirmWhatsapp={canConfirmOrderWhatsApp}
          onWhatsAppConfirm={confirmWhatsApp}
          onComposer={(round) => openComposer(selectedGroup.table.number, round)}
          onRelease={() => release(selectedGroup.table.number)}
          onPay={(method) => pay(selectedGroup.table.number, method)}
          onReopen={() => reopen(selectedGroup.table.number)}
        />
      )}

      {composer && (
        <OrderComposer
          key={`${composer.tableNumber}-${composer.round ? "round" : "new"}`}
          tableNumber={composer.tableNumber}
          round={composer.round}
          waiterName={waiterName}
          onBackToTable={() => {
            setComposer(null);
            setTableOpen(composer.tableNumber);
          }}
        />
      )}
    </div>
  );
}

function ReadyOrderCard({
  order,
  onServe,
}: {
  order: Order;
  onServe: () => void;
}) {
  return (
    <article className="waiter-ready-card">
      <div className="waiter-ready-card__head">
        <span className="waiter-ready-card__table">
          Mesa {order.tableNumber}
        </span>
        <StatusBadge status={order.status} serviceType="dine_in" />
        <span className="waiter-ready-card__time">
          <Clock3 size={12} /> {timeAgo(order.updatedAt)}
        </span>
      </div>

      <div className="waiter-ready-card__body">
        <div>
          <strong>{order.customerName}</strong>
          <span>
            {order.code} · {order.tableZone} · {orderItemsCount(order)} ítems
          </span>
        </div>
      </div>

      <ul className="waiter-ready-card__items">
        {order.items.map((item) => (
          <li key={`${item.productId}-${item.notes}`}>
            <span>{item.quantity}×</span>
            <div>
              <strong>{item.name}</strong>
              {item.notes && <small>{item.notes}</small>}
            </div>
          </li>
        ))}
      </ul>

      <button
        type="button"
        className="btn btn--success btn--full"
        onClick={onServe}
      >
        <HandPlatter size={16} />
        Servir en mesa {order.tableNumber}
        <ArrowRight size={15} />
      </button>
    </article>
  );
}

function TableDrawer({
  group,
  onClose,
  onServe,
  onMarkReady,
  onReturnToKitchen,
  canConfirmWhatsapp: canVerifyWhatsApp,
  onWhatsAppConfirm,
  onComposer,
  onRelease,
  onPay,
  onReopen,
}: {
  group: TableGroup;
  onClose: () => void;
  onServe: (order: Order) => void;
  onMarkReady: (order: Order) => void;
  onReturnToKitchen: (order: Order) => void;
  canConfirmWhatsapp: boolean;
  onWhatsAppConfirm: (orderId: string) => Promise<void>;
  onComposer: (round: boolean) => void;
  onRelease: () => void;
  onPay: (method: PaymentMethod) => void;
  onReopen: () => void;
}) {
  const { state, staffSession } = useApp();
  const [payMethod, setPayMethod] = useState<PaymentMethod>("cash");
  const [confirmingOrderId, setConfirmingOrderId] = useState<string | null>(null);
  const allServed =
    group.orders.length > 0 &&
    group.orders.every((order) => order.status === "delivered");
  const canRelease = allServed && group.bill.dueTotal === 0;
  const ready = group.ready.length;

  const confirmOrder = async (orderId: string) => {
    setConfirmingOrderId(orderId);
    try {
      await onWhatsAppConfirm(orderId);
    } finally {
      setConfirmingOrderId(null);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      position="right"
      className="waiter-table-drawer"
      label="Cerrar detalle de mesa"
    >
      <div className="waiter-drawer__head">
        <div className="waiter-drawer__title">
          <span className={`waiter-drawer__number waiter-drawer__number--${group.state}`}>
            {group.table.number}
          </span>
          <div>
            <span className="eyebrow eyebrow--small">
              {group.state === "free" ? "Mesa libre" : "Mesa en servicio"}
            </span>
            <h2>
              Mesa {group.table.number} · {group.table.zone}
            </h2>
            <p>
              {group.table.seats} puestos ·{" "}
              {group.orders.length
                ? `${group.orders.length} comanda${group.orders.length === 1 ? "" : "s"}`
                : "sin comandas"}
            </p>
          </div>
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          aria-label="Cerrar"
        >
          <X size={18} />
        </button>
      </div>

      {group.state === "free" ? (
        <div className="waiter-drawer__free">
          <span>
            <HandPlatter size={28} />
          </span>
          <strong>Esta mesa está lista para recibir clientes</strong>
          <p>
            Toma la comanda desde aquí. Se enviará a cocina con el número de
            mesa y quedará bloqueada hasta que la liberes.
          </p>
          <button
            type="button"
            className="btn btn--primary btn--lg"
            onClick={() => onComposer(false)}
          >
            <Plus size={17} />
            Tomar pedido
          </button>
        </div>
      ) : (
        <>
          <div className="waiter-drawer__summary">
            <div>
              <small>Comandas</small>
              <strong>{group.orders.length}</strong>
            </div>
            <div>
              <small>En cocina</small>
              <strong>{group.active.length}</strong>
            </div>
            <div>
              <small>Por servir</small>
              <strong>{ready}</strong>
            </div>
          </div>

          <div className={`waiter-payment ${group.bill.allPaid ? "is-paid" : ""}`}>
            <div className="waiter-payment__head">
              <span>
                <Wallet size={14} />
                Cobro de la mesa
              </span>
              <span
                className={`waiter-payment__status ${
                  group.bill.allPaid
                    ? "is-paid"
                    : group.bill.partiallyPaid
                      ? "is-partial"
                      : ""
                }`}
              >
                {group.bill.allPaid
                  ? "Pagada"
                  : group.bill.partiallyPaid
                    ? "Pago parcial"
                    : "Por cobrar"}
              </span>
            </div>

            <div className="waiter-payment__amount">
              <small>{group.bill.allPaid ? "Total cobrado" : "Por cobrar"}</small>
              <strong>
                {money(
                  group.bill.allPaid ? group.bill.paidTotal : group.bill.dueTotal,
                )}
              </strong>
              {group.bill.partiallyPaid && (
                <em>Pagado antes: {money(group.bill.paidTotal)}</em>
              )}
            </div>

            {!group.bill.allPaid ? (
              <>
                <div className="waiter-payment__methods">
                  {PAYMENT_METHODS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={payMethod === option ? "is-active" : ""}
                      onClick={() => setPayMethod(option)}
                    >
                      {option === "cash" ? <Banknote size={15} /> : <Smartphone size={15} />}
                      {PAYMENT_LABELS[option]}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn--success btn--full"
                  onClick={() => onPay(payMethod)}
                >
                  <Check size={15} />
                  Marcar mesa como pagada
                </button>
              </>
            ) : (
              <div className="waiter-payment__done">
                <span>
                  <Check size={14} />
                  {PAYMENT_LABELS[group.bill.paidMethod ?? "cash"]}
                  {group.bill.lastPaidAt
                    ? ` · ${formatClock(group.bill.lastPaidAt)}`
                    : ""}
                </span>
                <button type="button" onClick={onReopen}>
                  Reabrir cuenta
                </button>
              </div>
            )}
          </div>

          <div className="waiter-drawer__orders">
            {group.orders.map((order) => (
              <article
                className={`waiter-order waiter-order--${order.status}`}
                key={order.id}
              >
                <div className="waiter-order__head">
                  <div>
                    <strong>{order.code}</strong>
                    <small>
                      {formatClock(order.createdAt)} · {orderItemsCount(order)} ítems
                    </small>
                  </div>
                  <StatusBadge status={order.status} serviceType="dine_in" />
                </div>

                <div className="waiter-order__customer">
                  <span>{order.customerName}</span>
                  <small>{order.tableZone}</small>
                </div>

                <ul className="waiter-order__items">
                  {order.items.map((item) => (
                    <li key={`${item.productId}-${item.notes}`}>
                      <span>{item.quantity}×</span>
                      <div>
                        <strong>{item.name}</strong>
                        {item.notes && <small>{item.notes}</small>}
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="waiter-order__foot">
                  <span>
                    <HandPlatter size={12} />
                    {order.waiter ?? "Sin asignar"}
                  </span>
                  {order.status === "ready" && (
                    <button
                      type="button"
                      className="btn btn--success btn--sm"
                      onClick={() => onServe(order)}
                    >
                      <HandPlatter size={14} />
                      Servir
                    </button>
                  )}
                  {order.status === "ready" && (
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => onReturnToKitchen(order)}
                    >
                      Devolver
                    </button>
                  )}
                  {order.status === "pending" &&
                    (needsWhatsappConfirmationBeforeKitchen(order) ? (
                      <span className="waiter-order__wait">
                        <MessageCircle size={12} />
                        Esperando WhatsApp
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn--outline btn--sm"
                        onClick={() => onMarkReady(order)}
                      >
                        <ChefHat size={14} />
                        Marcar listo
                      </button>
                    ))}
                </div>
                <div
                  className={`waiter-order__whatsapp ${
                    isWhatsappConfirmationVerified({
                      confirmedAt: order.whatsappConfirmedAt,
                      confirmedBy: order.whatsappConfirmedBy,
                    })
                      ? "is-confirmed"
                      : "is-pending"
                  }`}
                >
                  {isWhatsappConfirmationVerified({
                    confirmedAt: order.whatsappConfirmedAt,
                    confirmedBy: order.whatsappConfirmedBy,
                  }) ? (
                    <span>
                      Validó{" "}
                      {state.staff.find(
                        (member) =>
                          member.profileId === order.whatsappConfirmedBy,
                      )?.name ??
                        (staffSession &&
                        staffSession.id === order.whatsappConfirmedBy
                          ? staffSession.fullName
                          : "personal autorizado")}{" "}
                      ·{" "}
                      {formatClock(order.whatsappConfirmedAt!)}
                    </span>
                  ) : (
                    <>
                      <span>Validar mensaje recibido</span>
                      {canVerifyWhatsApp && (
                        <button
                          type="button"
                          className="btn btn--outline btn--sm"
                          onClick={() => void confirmOrder(order.id)}
                          disabled={confirmingOrderId === order.id}
                          aria-busy={confirmingOrderId === order.id}
                        >
                          {confirmingOrderId === order.id
                            ? "Registrando…"
                            : "Confirmar WhatsApp"}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>

          <div className="waiter-drawer__foot">
            <button
              type="button"
              className="btn btn--outline btn--grow"
              onClick={() => onComposer(true)}
            >
              <Plus size={15} />
              Agregar ronda
            </button>
            <button
              type="button"
              className={`btn btn--grow ${canRelease ? "btn--success" : "btn--outline"}`}
              onClick={onRelease}
              disabled={!canRelease}
            >
              <Check size={15} />
              Liberar mesa
            </button>
          </div>
          {!canRelease && (
            <p className="waiter-drawer__hint">
              {!allServed
                ? "Para liberar la mesa, primero sirve todas sus comandas."
                : "Cobra la mesa antes de liberarla."}
            </p>
          )}
        </>
      )}
    </Modal>
  );
}

function OrderComposer({
  tableNumber,
  round,
  waiterName,
  onBackToTable,
}: {
  tableNumber: number;
  round: boolean;
  waiterName: string;
  onBackToTable: () => void;
}) {
  const { state, placeTableOrder } = useApp();
  const { notify } = useToast();
  const table = TABLES.find((item) => item.number === tableNumber) ?? TABLES[0];
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"Todas" | Category>("Todas");
  const [lines, setLines] = useState<
    Record<string, { quantity: number; notes: string }>
  >({});
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  // Una clave por apertura de la comanda: si el envío falla y se reintenta,
  // el servidor devuelve la misma comanda en lugar de duplicarla.
  const idempotencyKeyRef = useRef<string | null>(null);
  if (!idempotencyKeyRef.current) {
    idempotencyKeyRef.current = createIdempotencyKey();
  }

  const visibleProducts = state.products.filter((product) => {
    if (!product.available) return false;
    if (category !== "Todas" && product.category !== category) return false;
    const term = query.trim().toLowerCase();
    if (!term) return true;
    return `${product.name} ${product.description}`.toLowerCase().includes(term);
  });

  const selectedLines = Object.entries(lines).flatMap(([productId, line]) => {
    const product = state.products.find((item) => item.id === productId);
    return product && line.quantity > 0
      ? [{ product, quantity: line.quantity, notes: line.notes }]
      : [];
  });

  const itemCount = selectedLines.reduce((sum, line) => sum + line.quantity, 0);

  const changeQuantity = (productId: string, delta: number) => {
    setLines((prev) => {
      const current = prev[productId] ?? { quantity: 0, notes: "" };
      return {
        ...prev,
        [productId]: {
          ...current,
          quantity: Math.max(0, current.quantity + delta),
        },
      };
    });
  };

  const setLineNote = (productId: string, notes: string) => {
    setLines((prev) => {
      const current = prev[productId] ?? { quantity: 0, notes: "" };
      return { ...prev, [productId]: { ...current, notes } };
    });
  };

  const submit = async () => {
    if (submittingRef.current) return;
    if (!selectedLines.length) {
      notify("Agrega al menos un producto a la comanda", "error");
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const order = await placeTableOrder({
        tableNumber,
        customerName,
        phone,
        paymentMethod: "cash",
        waiter: WAITER_NAME,
        items: selectedLines.map((line) => ({
          productId: line.product.id,
          quantity: line.quantity,
          notes: line.notes,
        })),
        idempotencyKey: idempotencyKeyRef.current ?? undefined,
      });
      if (!order) {
        // La clave se conserva para que el reintento no cree otra comanda.
        notify("No pudimos crear la comanda. Revisa el menú.", "error");
        return;
      }
      notify(
        `${order.code} enviada a cocina · Mesa ${tableNumber}${round ? " · nueva ronda" : ""}`,
      );
      onBackToTable();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open
      onClose={onBackToTable}
      position="right"
      className="waiter-composer"
      label="Cerrar comanda"
    >
      <div className="waiter-composer__head">
        <button
          type="button"
          className="waiter-composer__back"
          onClick={onBackToTable}
        >
          <ArrowLeft size={15} />
          Volver a la mesa
        </button>
        <div className="waiter-composer__head-copy">
          <span className="eyebrow eyebrow--small">
            {round ? "Nueva ronda" : "Nueva comanda"}
          </span>
          <h2>
            Mesa {table.number} <em>· {table.zone}</em>
          </h2>
          <p>
            {table.seats} puestos · {waiterName}
          </p>
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={onBackToTable}
          aria-label="Cerrar"
        >
          <X size={18} />
        </button>
      </div>

      <div className="waiter-composer__body">
        <div className="waiter-composer__notice">
          <Info size={15} />
          <span>
            {round
              ? "La ronda se envía como una comanda independiente para no mezclar tiempos de cocina."
              : "La comanda entra a cocina con el número de mesa. Nadie más puede tomar esta mesa hasta liberarla."}
          </span>
        </div>

        <div className="waiter-composer__search">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar taco, bebida o especial"
            aria-label="Buscar productos"
          />
        </div>

        <div className="waiter-composer__cats">
          {CATEGORIES.map((item) => (
            <button
              type="button"
              key={item}
              className={category === item ? "is-active" : ""}
              onClick={() => setCategory(item)}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="waiter-products">
          {visibleProducts.map((product) => {
            const line = lines[product.id];
            const quantity = line?.quantity ?? 0;
            return (
              <div
                className={`waiter-product ${quantity > 0 ? "is-selected" : ""}`}
                key={product.id}
              >
                <img src={product.image} alt="" />
                <div className="waiter-product__copy">
                  <strong>{product.name}</strong>
                  <small>{product.prepTime} · Hecho al momento</small>
                  <button
                    type="button"
                    className="waiter-product__note"
                    onClick={() =>
                      setNoteFor(noteFor === product.id ? null : product.id)
                    }
                  >
                    <MessageCircle size={12} />
                    {line?.notes ? "Editar nota" : "Agregar nota"}
                  </button>
                  {noteFor === product.id && (
                    <input
                      className="waiter-product__noteinput"
                      value={line?.notes ?? ""}
                      onChange={(event) =>
                        setLineNote(product.id, event.target.value)
                      }
                      placeholder="Ej: sin cebolla, salsa aparte"
                      aria-label={`Nota para ${product.name}`}
                    />
                  )}
                </div>
                <div className="waiter-stepper">
                  <button
                    type="button"
                    onClick={() => changeQuantity(product.id, -1)}
                    disabled={quantity === 0}
                    aria-label={`Quitar ${product.name}`}
                  >
                    <Minus size={14} />
                  </button>
                  <span>{quantity}</span>
                  <button
                    type="button"
                    onClick={() => changeQuantity(product.id, 1)}
                    aria-label={`Agregar ${product.name}`}
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
            );
          })}
          {visibleProducts.length === 0 && (
            <div className="waiter-empty waiter-empty--small">
              <span>
                <Search size={20} />
              </span>
              <div>
                <strong>Sin resultados</strong>
                <p>Prueba con otro nombre o cambia la categoría.</p>
              </div>
            </div>
          )}
        </div>

        <div className="waiter-customer">
          <label className="form-field">
            <span>Cliente o mesa</span>
            <input
              value={customerName}
              onChange={(event) => setCustomerName(event.target.value)}
              placeholder={`Mesa ${table.number}`}
            />
          </label>
          <label className="form-field">
            <span>Teléfono <em>opcional</em></span>
            <input
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="300 000 0000"
              inputMode="tel"
            />
          </label>
        </div>
      </div>

      <div className="waiter-composer__foot">
        <div>
          <small>
            {itemCount} ítem{itemCount === 1 ? "" : "s"}
          </small>
        </div>
        <button
          type="button"
          className="btn btn--primary btn--grow"
          onClick={submit}
          disabled={!selectedLines.length || submitting}
        >
          <ChefHat size={16} />
          {submitting
            ? "Enviando a cocina..."
            : round
              ? "Enviar ronda a cocina"
              : "Enviar a cocina"}
        </button>
      </div>
    </Modal>
  );
}
