import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Bike,
  CalendarDays,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  CreditCard,
  ExternalLink,
  Home,
  MapPin,
  MessageCircle,
  Navigation,
  PackageCheck,
  Phone,
  ShieldCheck,
  Star,
  Store,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useApp } from "../store";
import { Avatar, Brand, Modal, RoleSwitcher, StatusBadge, useToast } from "../components/UI";
import BranchSwitcher from "../components/BranchSwitcher";
import { seedBranches } from "../data";
import type { Branch, Order } from "../types";
import {
  PAYMENT_LABELS,
  formatClock,
  money,
  orderItemsCount,
  timeAgo,
} from "../lib";
import { calculateTeamShiftProgress } from "../lib/shiftProgress";
import { deliveryStatusAfterRouteAction, isOrderDeliveredBy } from "../lib/orderActions";
import {
  isAutomatedWhatsappConfirmation,
  isWhatsappConfirmationVerified,
} from "../lib/whatsappConfirmation";
import { buildCustomerWhatsAppChatLink } from "../lib/whatsapp";

const COURIER = "Diego Ramírez";

function resolvePickupBranch(
  branches: Branch[],
  activeBranch: Branch | undefined,
  order: Order,
): Branch | undefined {
  const list = branches.length ? branches : seedBranches;
  return (
    list.find((branch) => branch.id === (order.branchId ?? activeBranch?.id)) ??
    activeBranch
  );
}

function formatShiftMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (hours === 0) return `${remainingMinutes} min`;
  if (remainingMinutes === 0) return `${hours} h`;
  return `${hours} h ${remainingMinutes} min`;
}

export default function DeliveryApp() {
  const {
    state,
    storeInfo,
    activeBranch,
    staffSession,
    canConfirmOrderWhatsApp,
    updateOrderStatus,
    confirmOrderWhatsApp,
  } = useApp();
  const { notify } = useToast();
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [routeRequest, setRouteRequest] = useState<{
    order: Order;
    updateStatus: boolean;
  } | null>(null);
  const [completedOpen, setCompletedOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  const pendingOrderRef = useRef<string | null>(null);

  useEffect(() => {
    const updateTime = () => setNow(Date.now());
    const interval = window.setInterval(updateTime, 60_000);
    document.addEventListener("visibilitychange", updateTime);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", updateTime);
    };
  }, []);

  const courier = useMemo(() => {
    if (!staffSession) {
      return state.staff.find((member) => member.role === "Domiciliario");
    }
    return (
      state.staff.find((member) => member.profileId === staffSession.id) ??
      state.staff.find(
        (member) =>
          member.role === "Domiciliario" &&
          member.name.trim().toLowerCase() ===
            staffSession.fullName.trim().toLowerCase(),
      ) ??
      state.staff.find((member) => member.role === "Domiciliario")
    );
  }, [staffSession, state.staff]);
  const courierName = (courier?.name ?? staffSession?.fullName ?? COURIER).trim();
  const courierRating =
    courier?.rating !== undefined ? courier.rating.toFixed(1) : "—";
  const courierDeliveries = courier?.deliveries ?? 0;
  const selectedOrder = useMemo(
    () =>
      state.orders.find((order) => order.id === selectedOrderId) ?? null,
    [state.orders, selectedOrderId],
  );

  const goHome = () => {
    setSelectedOrderId(null);
    setCompletedOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const readyOrders = state.orders.filter(
    (order) =>
      order.serviceType === "delivery" &&
      order.status === "ready" &&
      (!order.courier || order.courier === courierName),
  );
  const activeOrders = state.orders.filter(
    (order) =>
      order.serviceType === "delivery" &&
      (order.status === "picked_up" || order.status === "on_the_way") &&
      (!order.courier || order.courier === courierName),
  );
  const completedOrders = useMemo(
    () =>
      state.orders
        .filter((order) => isOrderDeliveredBy(order, courierName))
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [courierName, state.orders],
  );
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const completedToday = completedOrders.filter(
    (order) => order.updatedAt >= todayStart.getTime(),
  );
  const earningsToday = completedToday.reduce(
    (sum, order) => sum + (order.deliveryFee ?? 0) + (order.tip ?? 0),
    0,
  );
  const tipsToday = completedToday.reduce(
    (sum, order) => sum + (order.tip ?? 0),
    0,
  );
  // Totales de todo el equipo para la tarjeta «Jornada del equipo».
  const teamCompletedOrders = state.orders.filter(
    (order) => order.serviceType === "delivery" && order.status === "delivered",
  );
  const teamCompletedToday = teamCompletedOrders.filter(
    (order) => order.updatedAt >= todayStart.getTime(),
  );
  const teamEarningsToday = teamCompletedToday.reduce(
    (sum, order) => sum + (order.deliveryFee ?? 0) + (order.tip ?? 0),
    0,
  );
  const teamActiveOrders = state.orders.filter(
    (order) =>
      order.serviceType === "delivery" &&
      (order.status === "picked_up" || order.status === "on_the_way"),
  );
  const teamActiveDue = teamActiveOrders.reduce(
    (sum, order) => sum + (order.paidAt ? 0 : order.total),
    0,
  );
  const teamEffectiveness =
    teamCompletedOrders.length + teamActiveOrders.length > 0
      ? Math.round(
          (teamCompletedOrders.length /
            (teamCompletedOrders.length + teamActiveOrders.length)) *
            100,
        )
      : 0;
  const teamShiftProgress = useMemo(
    () => calculateTeamShiftProgress(state.staff, now),
    [state.staff, now],
  );
  const shiftProgressPercent = teamShiftProgress.averagePercent ?? 0;
  const teamPeopleLabel =
    teamShiftProgress.includedCount === 1
      ? "1 persona"
      : `${teamShiftProgress.includedCount} personas`;
  const shiftProgressDetails =
    teamShiftProgress.averagePercent === null
      ? "Sin turnos activos válidos"
      : `${formatShiftMinutes(teamShiftProgress.elapsedMinutes)} de ${formatShiftMinutes(teamShiftProgress.scheduledMinutes)} programadas · ${teamPeopleLabel}`;

  const busy = pendingOrderId !== null;

  const runOrderAction = async (
    order: Order,
    action: () => Promise<boolean>,
    successMessage: string,
  ): Promise<boolean> => {
    if (pendingOrderRef.current) return false;
    pendingOrderRef.current = order.id;
    setPendingOrderId(order.id);
    try {
      const ok = await action();
      if (ok) notify(successMessage);
      return ok;
    } finally {
      pendingOrderRef.current = null;
      setPendingOrderId(null);
    }
  };

  const acceptOrder = (order: Order) => {
    void runOrderAction(
      order,
      () => updateOrderStatus(order.id, "picked_up", courierName),
      `Pedido ${order.code} recogido. ¡Buen camino!`,
    );
  };
  const startRoute = (order: Order) => {
    setRouteRequest({ order, updateStatus: true });
  };
  const viewRoute = (order: Order) => {
    setRouteRequest({ order, updateStatus: false });
  };
  const finishRouteStart = (order: Order, provider?: "maps" | "waze") => {
    const nextStatus = deliveryStatusAfterRouteAction(
      routeRequest?.updateStatus ?? false,
    );
    if (nextStatus) {
      void runOrderAction(
        order,
        () => updateOrderStatus(order.id, nextStatus, courierName),
        provider
          ? `Pedido ${order.code} en camino a ${order.customerName.split(" ")[0]}. Abriendo ${
              provider === "maps" ? "Google Maps" : "Waze"
            }.`
          : `Pedido ${order.code} en camino a ${order.customerName.split(" ")[0]}. Puedes abrir la ruta desde el detalle.`,
      ).then((ok) => {
        if (ok) setSelectedOrderId(null);
      });
    }
    setRouteRequest(null);
  };
  const chooseRouteApp = (order: Order, provider: "maps" | "waze") => {
    finishRouteStart(order, provider);
  };
  const continueWithoutNavigation = (order: Order) => {
    finishRouteStart(order);
  };
  const deliver = (order: Order) => {
    void runOrderAction(
      order,
      () => updateOrderStatus(order.id, "delivered", courierName),
      `Pedido ${order.code} entregado. ¡Bien hecho!`,
    ).then((ok) => {
      if (ok) setSelectedOrderId(null);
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

  return (
    <div className="delivery-app">
      <header className="delivery-topbar">
        <div className="delivery-topbar__brand">
          <button type="button" className="brand-button" onClick={goHome} aria-label="Ir al inicio">
            <Brand />
          </button>
          <span className="courier-mode">
            <Bike size={13} />
            Modo domiciliario
          </span>
        </div>
        <div className="delivery-topbar__right">
          <span className="courier-online">
            <span className="live-dot" /> Conectado
          </span>
          <BranchSwitcher />
          <RoleSwitcher />
          <button type="button" className="icon-button icon-button--soft" aria-label="Notificaciones" onClick={() => notify("No tienes notificaciones nuevas", "info")}>
            <MessageCircle size={17} />
          </button>
          <div className="courier-user">
            <Avatar name={courierName} size="sm" tone="green" />
            <span>
              <strong>{courierName}</strong>
              <small>Domiciliario</small>
            </span>
          </div>
        </div>
      </header>

      <main className="delivery-content">
        <div className="delivery-pickup-banner" role="status">
          <span className="delivery-pickup-banner__icon">
            <Store size={19} />
          </span>
          <div className="delivery-pickup-banner__copy">
            <small>Sucursal de recogida</small>
            <strong>{storeInfo.name}</strong>
            <span>
              <MapPin size={13} /> {storeInfo.address}, {storeInfo.city}
            </span>
          </div>
          {storeInfo.phone && (
            <a
              href={`tel:${storeInfo.phone.replace(/\s+/g, "")}`}
              className="btn btn--outline btn--sm delivery-pickup-banner__call"
            >
              <Phone size={14} /> {storeInfo.phone}
            </a>
          )}
        </div>

        <div className="delivery-head">
          <div>
            <span className="eyebrow eyebrow--small">
              <span className="eyebrow__line" />
              {new Intl.DateTimeFormat("es-CO", {
                timeZone: "America/Bogota",
                weekday: "long",
                day: "numeric",
                month: "long",
              }).format(new Date())}
            </span>
            <h1>Tu ruta de hoy</h1>
            <p>Recoge, entrega y mantén a todos felices. Tú marcas el ritmo.</p>
          </div>
          <div className="delivery-shift">
            <span className="delivery-shift__icon">
              <Clock3 size={17} />
            </span>
            <span>
              <small>Avance del equipo</small>
              <strong>
                {teamShiftProgress.averagePercent === null
                  ? "—"
                  : `${teamShiftProgress.averagePercent}%`}
              </strong>
            </span>
            <span className="delivery-shift__progress">
              <span style={{ width: `${shiftProgressPercent}%` }} />
            </span>
            <small>{shiftProgressDetails}</small>
          </div>
        </div>

        <div className="delivery-stats">
          <div className="delivery-stat">
            <span className="delivery-stat__icon delivery-stat__icon--green">
              <CircleCheck size={19} />
            </span>
            <div>
              <small>Entregas completadas</small>
              <strong>{completedOrders.length}</strong>
            </div>
            <span className="delivery-stat__foot">
              <TrendingUp size={12} /> {completedToday.length} hoy
            </span>
          </div>
          <div className="delivery-stat">
            <span className="delivery-stat__icon delivery-stat__icon--orange">
              <Navigation size={19} />
            </span>
            <div>
              <small>En curso</small>
              <strong>{activeOrders.length}</strong>
            </div>
            <span className="delivery-stat__foot">Ahora mismo</span>
          </div>
          <div className="delivery-stat">
            <span className="delivery-stat__icon delivery-stat__icon--red">
              <Wallet size={19} />
            </span>
            <div>
              <small>Tus ganancias de hoy</small>
              <strong>{money(earningsToday)}</strong>
            </div>
            <span className="delivery-stat__foot">
              + {money(tipsToday)} propinas
            </span>
          </div>
          <div className="delivery-stat">
            <span className="delivery-stat__icon delivery-stat__icon--blue">
              <Star size={19} />
            </span>
            <div>
              <small>Calificación</small>
              <strong>{courierRating}</strong>
            </div>
            <span className="delivery-stat__foot">{courierDeliveries} entregas</span>
          </div>
        </div>

        <div className="delivery-layout">
          <div className="delivery-main">
            <section className="delivery-section">
              <div className="delivery-section__head">
                <div>
                  <span className="delivery-section__eyebrow">
                    <span className="live-dot" /> Listos para recoger
                  </span>
                  <h2>Pedidos disponibles</h2>
                </div>
                <span className="delivery-section__count">{readyOrders.length} {readyOrders.length === 1 ? "pedido" : "pedidos"}</span>
              </div>

              {readyOrders.length ? (
                <div className="delivery-cards">
                  {readyOrders.map((order) => (
                    <ReadyOrderCard
                      key={order.id}
                      order={order}
                      busy={busy}
                      onAccept={() => acceptOrder(order)}
                      onOpen={() => setSelectedOrderId(order.id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="delivery-empty">
                  <span><PackageCheck size={22} /></span>
                  <div>
                    <strong>No hay pedidos esperando</strong>
                    <p>Te avisaremos en cuanto la cocina marque uno como listo.</p>
                  </div>
                </div>
              )}
            </section>

            <section className="delivery-section">
              <div className="delivery-section__head">
                <div>
                  <span className="delivery-section__eyebrow">
                    <Bike size={13} /> En tu ruta
                  </span>
                  <h2>Entregas activas</h2>
                </div>
                <span className="delivery-section__count">{activeOrders.length} en curso</span>
              </div>

              {activeOrders.length ? (
                <div className="delivery-cards delivery-cards--active">
                  {activeOrders.map((order) => (
                    <ActiveOrderCard
                      key={order.id}
                      order={order}
                      busy={busy}
                      onStart={() => startRoute(order)}
                      onViewRoute={() => viewRoute(order)}
                      onDeliver={() => deliver(order)}
                      onOpen={() => setSelectedOrderId(order.id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="delivery-empty">
                  <span><Bike size={22} /></span>
                  <div>
                    <strong>Ruta despejada</strong>
                    <p>Recoge un pedido disponible para comenzar una entrega.</p>
                  </div>
                </div>
              )}
            </section>

            <section className="delivery-completed">
              <button
                type="button"
                className="delivery-completed__toggle"
                onClick={() => setCompletedOpen((value) => !value)}
              >
                <span>
                  <CircleCheck size={17} />
                  Completadas hoy
                  <b>{completedOrders.length}</b>
                </span>
                <ChevronRight size={16} className={completedOpen ? "is-open" : ""} />
              </button>
              {completedOpen && (
                <div className="delivery-completed__list">
                  {completedOrders.slice(0, 5).map((order) => (
                    <div key={order.id}>
                      <span className="delivery-completed__check"><Check size={12} /></span>
                      <span>
                        <strong>{order.customerName}</strong>
                        <small>{order.code} · {order.address}</small>
                      </span>
                      <span>
                        <strong>{formatClock(order.updatedAt)}</strong>
                        <small>{money(order.deliveryFee)} domicilio</small>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside className="delivery-side">
            <div className="delivery-turn-card">
              <div className="delivery-turn-card__head">
                <span className="eyebrow eyebrow--small">Jornada del equipo</span>
                <span
                  className={`courier-online ${
                    teamShiftProgress.includedCount ? "" : "courier-online--empty"
                  }`}
                  aria-live="polite"
                >
                  <span
                    className={
                      teamShiftProgress.includedCount
                        ? "live-dot"
                        : "delivery-shift__empty-dot"
                    }
                  />
                  {teamShiftProgress.includedCount
                    ? `${teamPeopleLabel} elegibles`
                    : "Sin horarios"}
                </span>
              </div>
              <div className="delivery-turn-card__earnings">
                <small>Ganancias del equipo hoy</small>
                <strong>{money(teamEarningsToday)}</strong>
                <span>Incluye domicilios y propinas de todos</span>
              </div>
              <div className="delivery-turn-card__metrics">
                <div>
                  <strong>{teamCompletedToday.length}</strong>
                  <small>Entregas</small>
                </div>
                <div>
                  <strong>{money(teamActiveDue)}</strong>
                  <small>Por cobrar</small>
                </div>
                <div>
                  <strong>{teamEffectiveness}%</strong>
                  <small>Efectividad</small>
                </div>
              </div>
              <div className="delivery-turn-card__meter">
                <div>
                  <span>Avance del equipo</span>
                  <strong>
                    {teamShiftProgress.averagePercent === null
                      ? "—"
                      : `${teamShiftProgress.averagePercent}%`}
                  </strong>
                </div>
                <div className="delivery-turn-card__bar">
                  <span style={{ width: `${shiftProgressPercent}%` }} />
                </div>
                <small className="delivery-turn-card__shift-details">
                  {shiftProgressDetails}
                </small>
              </div>
            </div>

            <div className="delivery-support">
              <span className="delivery-support__icon">
                <HeadsetIcon />
              </span>
              <div>
                <strong>¿Necesitas ayuda?</strong>
                <p>Central de domiciliarios</p>
              </div>
              <a href="tel:3105552214" className="icon-button icon-button--soft" aria-label="Llamar central">
                <Phone size={15} />
              </a>
            </div>

            <div className="delivery-safety">
              <ShieldCheck size={16} />
              <p>
                Recuerda confirmar la entrega solo cuando el cliente tenga el pedido en sus
                manos.
              </p>
            </div>
          </aside>
        </div>
      </main>

      <DeliveryOrderModal
        order={selectedOrder}
        busy={busy}
        onClose={() => setSelectedOrderId(null)}
        canConfirmWhatsapp={canConfirmOrderWhatsApp}
        onWhatsAppConfirm={confirmWhatsApp}
        onViewRoute={(order) => viewRoute(order)}
        onStart={(order) => {
          startRoute(order);
          setSelectedOrderId(null);
        }}
        onDeliver={(order) => deliver(order)}
        onAccept={(order) => {
          acceptOrder(order);
          setSelectedOrderId(null);
        }}
      />

      <RouteChoiceModal
        order={routeRequest?.order ?? null}
        city={storeInfo.city}
        startRoute={routeRequest?.updateStatus ?? false}
        onClose={() => setRouteRequest(null)}
        onChoose={chooseRouteApp}
        onContinueWithoutApp={continueWithoutNavigation}
      />
    </div>
  );
}

function ReadyOrderCard({
  order,
  busy,
  onAccept,
  onOpen,
}: {
  order: Order;
  busy: boolean;
  onAccept: () => void;
  onOpen: () => void;
}) {
  const { state, activeBranch, storeInfo } = useApp();
  const pickupBranch = resolvePickupBranch(
    state.branches,
    activeBranch,
    order,
  );
  const pickupName = pickupBranch?.name ?? storeInfo.name;
  const pickupAddress = pickupBranch
    ? `${pickupBranch.address}, ${pickupBranch.city}`
    : `${storeInfo.address}, ${storeInfo.city}`;
  const notes = order.items.filter((item) => item.notes);
  return (
    <article className="delivery-card delivery-card--ready">
      <div className="delivery-card__head">
        <div>
          <StatusBadge status={order.status} />
          <span className="delivery-card__code">{order.code}</span>
        </div>
        <span className="delivery-card__time">
          <Clock3 size={13} /> Listo {timeAgo(order.updatedAt)}
        </span>
      </div>
      <div className="delivery-card__body">
        <div className="delivery-card__customer">
          <Avatar name={order.customerName} />
          <div>
            <strong>{order.customerName}</strong>
            <span>{orderItemsCount(order)} ítems · {money(order.total)}</span>
          </div>
          <a href={`tel:${order.phone}`} className="icon-button icon-button--soft" aria-label="Llamar cliente">
            <Phone size={15} />
          </a>
        </div>
        <div className="delivery-card__route">
          <div className="delivery-route-line">
            <span className="delivery-route-dot delivery-route-dot--store"><Store size={11} /></span>
            <span className="delivery-route-track" />
            <span className="delivery-route-dot delivery-route-dot--home"><Home size={11} /></span>
          </div>
          <div className="delivery-route-labels">
            <span>
              <small>Recoge en</small>
              {pickupName}
              <em className="delivery-pickup-address">
                <MapPin size={11} /> {pickupAddress}
              </em>
            </span>
            <span>
              <small>Entrega en</small>
              {order.address}
            </span>
          </div>
        </div>
        {notes.length > 0 && (
          <div className="delivery-card__note">
            <MessageCircle size={13} />
            <span>{notes.map((item) => item.notes).join(" · ")}</span>
          </div>
        )}
        <div className="delivery-card__meta">
          <span><Navigation size={13} /> 2.4 km</span>
          <span><Bike size={13} /> 12 min aprox.</span>
          <span><CreditCard size={13} /> {order.paidAt ? "Pagado" : `${PAYMENT_LABELS[order.paymentMethod]} · Cobrar`}</span>
        </div>
      </div>
      <div className="delivery-card__actions">
        <button type="button" className="btn btn--outline btn--sm" onClick={onOpen}>
          Ver detalle
        </button>
        <button type="button" className="btn btn--primary btn--grow" onClick={onAccept} disabled={busy}>
          Recoger pedido
          <ArrowRight size={16} />
        </button>
      </div>
    </article>
  );
}

function ActiveOrderCard({
  order,
  busy,
  onStart,
  onViewRoute,
  onDeliver,
  onOpen,
}: {
  order: Order;
  busy: boolean;
  onStart: () => void;
  onViewRoute: () => void;
  onDeliver: () => void;
  onOpen: () => void;
}) {
  const onTheWay = order.status === "on_the_way";
  const customerWhatsAppLink = buildCustomerWhatsAppChatLink(order.phone);
  return (
    <article className={`delivery-card delivery-card--active ${onTheWay ? "is-on-way" : ""}`}>
      <div className="delivery-card__head">
        <div>
          <StatusBadge status={order.status} />
          <span className="delivery-card__code">{order.code}</span>
        </div>
        <span className="delivery-card__time">
          <Clock3 size={13} /> {onTheWay ? "En ruta" : "Recogido"} {timeAgo(order.updatedAt)}
        </span>
      </div>

      <div className="delivery-active-body">
        <div className="delivery-active-route">
          <span className="delivery-active-route__icon">
            <Navigation size={18} />
          </span>
          <div>
            <small>{onTheWay ? "Dirígete a" : "Inicia la ruta hacia"}</small>
            <strong>{order.address}</strong>
            <span>{order.addressNotes || "Sin indicaciones adicionales"}</span>
          </div>
          <button
            type="button"
            className="icon-button icon-button--soft"
            onClick={onViewRoute}
            aria-label="Ver dirección en mapas"
            title="Ver dirección en Google Maps o Waze"
          >
            <MapPin size={15} />
          </button>
        </div>

        <div className="delivery-active-customer">
          <Avatar name={order.customerName} />
          <div>
            <strong>{order.customerName}</strong>
            <span>{orderItemsCount(order)} ítems · {money(order.total)} · {order.paidAt ? "Pagado" : `Cobrar con ${PAYMENT_LABELS[order.paymentMethod]}`}</span>
          </div>
          <div className="delivery-active-customer__actions">
            <a
              href={`tel:${order.phone}`}
              className="icon-button icon-button--soft"
              aria-label={`Llamar a ${order.customerName}`}
              title={`Llamar a ${order.customerName}`}
            >
              <Phone size={15} />
            </a>
            {customerWhatsAppLink && (
              <a
                href={customerWhatsAppLink}
                target="_blank"
                rel="noopener noreferrer"
                className="icon-button icon-button--soft"
                aria-label={`Abrir WhatsApp con ${order.customerName}`}
                title={`Abrir WhatsApp con ${order.customerName}`}
              >
                <MessageCircle size={15} />
              </a>
            )}
          </div>
        </div>

        <div className="delivery-active-steps">
          <span className="is-done"><Check size={10} /> Recogido</span>
          <i />
          <span className={onTheWay ? "is-done" : ""}><Bike size={11} /> En camino</span>
          <i />
          <span><Home size={11} /> Entregado</span>
        </div>
      </div>

      <div className="delivery-card__actions">
        <button type="button" className="btn btn--outline btn--sm" onClick={onOpen}>
          Ver detalle
        </button>
        {onTheWay ? (
          <button type="button" className="btn btn--success btn--grow" onClick={onDeliver} disabled={busy}>
            <Check size={16} />
            Confirmar entrega
          </button>
        ) : (
          <button type="button" className="btn btn--primary btn--grow" onClick={onStart} disabled={busy}>
            Iniciar ruta
            <Navigation size={15} />
          </button>
        )}
      </div>
    </article>
  );
}

function RouteChoiceModal({
  order,
  city,
  startRoute,
  onClose,
  onChoose,
  onContinueWithoutApp,
}: {
  order: Order | null;
  city: string;
  startRoute: boolean;
  onClose: () => void;
  onChoose: (order: Order, provider: "maps" | "waze") => void;
  onContinueWithoutApp: (order: Order) => void;
}) {
  if (!order) return null;
  const base = order.address || order.customerName;
  const address = new RegExp(city.split(",")[0], "i").test(base)
    ? base
    : `${base}, ${city}`;
  const encoded = encodeURIComponent(address);
  return (
    <Modal
      open={Boolean(order)}
      onClose={onClose}
      className="route-choice-modal"
      label="Elegir aplicación de ruta"
    >
      <div className="route-choice">
        <div className="route-choice__head">
          <span className="route-choice__icon">
            <Navigation size={20} />
          </span>
          <div>
            <span className="eyebrow eyebrow--small">
              {startRoute ? "Iniciar ruta" : "Ver dirección"}
            </span>
            <h2>
              {startRoute
                ? "¿Con qué app vas a navegar?"
                : "¿Dónde quieres ver la dirección?"}
            </h2>
            <p>{address}</p>
          </div>
        </div>
        <div className="route-choice__apps">
          <a
            className="route-choice__app"
            href={`https://www.google.com/maps/dir/?api=1&destination=${encoded}`}
            target="_blank"
            rel="noreferrer"
            onClick={() => onChoose(order, "maps")}
          >
            <span className="route-choice__app-icon route-choice__app-icon--maps">
              <MapPin size={20} />
            </span>
            <span>
              <strong>Google Maps</strong>
              <small>Abrir la dirección y navegar</small>
            </span>
            <ExternalLink size={15} />
          </a>
          <a
            className="route-choice__app"
            href={`https://waze.com/ul?q=${encoded}&navigate=yes`}
            target="_blank"
            rel="noreferrer"
            onClick={() => onChoose(order, "waze")}
          >
            <span className="route-choice__app-icon route-choice__app-icon--waze">
              <Navigation size={20} />
            </span>
            <span>
              <strong>Waze</strong>
              <small>Abrir la ruta en Waze</small>
            </span>
            <ExternalLink size={15} />
          </a>
        </div>
        <div className="route-choice__actions">
          {startRoute && (
            <button
              type="button"
              className="btn btn--primary btn--full"
              onClick={() => onContinueWithoutApp(order)}
            >
              Continuar sin abrir mapas
            </button>
          )}
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Cancelar
          </button>
        </div>
      </div>
    </Modal>
  );
}

function DeliveryOrderModal({
  order,
  busy,
  onClose,
  canConfirmWhatsapp,
  onWhatsAppConfirm,
  onViewRoute,
  onStart,
  onDeliver,
  onAccept,
}: {
  order: Order | null;
  busy: boolean;
  onClose: () => void;
  canConfirmWhatsapp: boolean;
  onWhatsAppConfirm: (orderId: string) => Promise<void>;
  onViewRoute: (order: Order) => void;
  onStart: (order: Order) => void;
  onDeliver: (order: Order) => void;
  onAccept: (order: Order) => void;
}) {
  const { state, staffSession, activeBranch, storeInfo } = useApp();
  const { notify } = useToast();
  const pickupBranchForOrder = order
    ? resolvePickupBranch(state.branches, activeBranch, order)
    : undefined;
  const [confirmingWhatsApp, setConfirmingWhatsApp] = useState(false);
  if (!order) return null;
  const isReady = order.status === "ready";
  const isOnTheWay = order.status === "on_the_way";
  const whatsappConfirmed = isWhatsappConfirmationVerified({
    confirmedAt: order.whatsappConfirmedAt,
    confirmedBy: order.whatsappConfirmedBy,
  });
  const confirmerName =
    state.staff.find(
      (member) => member.profileId === order.whatsappConfirmedBy,
    )?.name ??
    (isAutomatedWhatsappConfirmation(order.whatsappConfirmedBy)
      ? "Verificación automática por WhatsApp"
      : staffSession && staffSession.id === order.whatsappConfirmedBy
        ? staffSession.fullName
        : "Personal autorizado");
  const confirmWhatsApp = async () => {
    setConfirmingWhatsApp(true);
    try {
      await onWhatsAppConfirm(order.id);
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "No se pudo registrar la validación. Inténtalo de nuevo.",
        "error",
      );
    } finally {
      setConfirmingWhatsApp(false);
    }
  };
  return (
    <Modal
      open={Boolean(order)}
      onClose={onClose}
      position="right"
      className="order-drawer delivery-detail"
      label="Cerrar detalle de entrega"
    >
      <div className="order-drawer__head">
        <div>
          <span className="eyebrow eyebrow--small">Detalle de entrega</span>
          <h2>{order.code}</h2>
          <span>{orderItemsCount(order)} ítems · {money(order.total)}</span>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar">
          <XIcon />
        </button>
      </div>

      <div className="delivery-detail__status">
        <StatusBadge status={order.status} />
        <span>{isReady ? "Listo para recoger en la taquería" : isOnTheWay ? "En camino al cliente" : "Pedido recogido"}</span>
      </div>

      <div className="delivery-detail__customer">
        <Avatar name={order.customerName} />
        <div>
          <strong>{order.customerName}</strong>
          <small>{order.phone}</small>
        </div>
        <a href={`tel:${order.phone}`} className="btn btn--outline btn--sm">
          <Phone size={14} /> Llamar
        </a>
      </div>

      <div className="drawer-section">
        <span className="drawer-label">Sucursal de recogida</span>
        <div className="delivery-detail__pickup">
          <span className="delivery-detail__address-icon"><Store size={17} /></span>
          <div>
            <strong>{pickupBranchForOrder?.name ?? storeInfo.name}</strong>
            <small>
              <MapPin size={12} />{" "}
              {pickupBranchForOrder
                ? `${pickupBranchForOrder.address}, ${pickupBranchForOrder.city}`
                : `${storeInfo.address}, ${storeInfo.city}`}
            </small>
          </div>
          {(pickupBranchForOrder?.phone ?? storeInfo.phone) && (
            <a
              href={`tel:${(pickupBranchForOrder?.phone ?? storeInfo.phone).replace(/\s+/g, "")}`}
              className="btn btn--outline btn--sm"
            >
              <Phone size={13} /> Llamar
            </a>
          )}
        </div>
      </div>

      <div className="drawer-section">
        <span className="drawer-label">Dirección de entrega</span>
        <div className="delivery-detail__address">
          <span className="delivery-detail__address-icon"><MapPin size={17} /></span>
          <div>
            <strong>{order.address}</strong>
            <small>{order.addressNotes || "Sin indicaciones adicionales"}</small>
          </div>
        </div>
        <div className="delivery-detail__meta">
          <span><CreditCard size={13} /> {order.paidAt ? "Pagado" : `Cobrar con ${PAYMENT_LABELS[order.paymentMethod]}`}</span>
          <button
            type="button"
            className="btn btn--outline btn--sm"
            onClick={() => onViewRoute(order)}
          >
            <MapPin size={14} /> Ver en mapa
          </button>
        </div>
        {order.paymentNotes && (
          <div className="delivery-detail__note">
            <MessageCircle size={15} />
            <span>
              <strong>Nota del cliente</strong>
              <small>{order.paymentNotes}</small>
            </span>
          </div>
        )}
      </div>

      <div className="drawer-section">
        <span className="drawer-label">Resumen del pedido</span>
        <div className="drawer-items">
          {order.items.map((item) => (
            <div className="drawer-item" key={`${item.productId}-${item.notes}`}>
              <img src={item.image} alt="" />
              <div>
                <strong><span>{item.quantity}×</span> {item.name}</strong>
                {item.notes && <small>{item.notes}</small>}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="drawer-totals">
        <div><span>Total pedido</span><strong>{money(order.total)}</strong></div>
        <div><span>Propina domiciliario</span><span>{money(order.tip ?? 0)}</span></div>
      </div>

      <div
        className={`delivery-detail__whatsapp ${
          whatsappConfirmed ? "is-confirmed" : "is-pending"
        }`}
      >
        <div>
          <strong>
            {whatsappConfirmed
              ? "WhatsApp verificado"
              : "Validación de WhatsApp pendiente"}
          </strong>
          <small>
            {whatsappConfirmed
              ? `Validó ${confirmerName} · ${formatClock(order.whatsappConfirmedAt!)}`
              : "Confirma solo después de comprobar el mensaje recibido."}
          </small>
        </div>
        {!whatsappConfirmed && canConfirmWhatsapp && (
          <button
            type="button"
            className="btn btn--outline btn--sm"
            onClick={() => void confirmWhatsApp()}
            disabled={confirmingWhatsApp}
            aria-busy={confirmingWhatsApp}
          >
            {confirmingWhatsApp ? "Registrando…" : "Confirmar WhatsApp"}
          </button>
        )}
      </div>

      <div className="order-drawer__actions">
        {isReady ? (
          <button type="button" className="btn btn--primary btn--grow" onClick={() => onAccept(order)} disabled={busy}>
            Recoger pedido
            <ArrowRight size={16} />
          </button>
        ) : isOnTheWay ? (
          <button type="button" className="btn btn--success btn--grow" onClick={() => onDeliver(order)} disabled={busy}>
            <Check size={16} />
            Confirmar entrega
          </button>
        ) : (
          <button type="button" className="btn btn--primary btn--grow" onClick={() => onStart(order)} disabled={busy}>
            Iniciar ruta
            <Navigation size={15} />
          </button>
        )}
      </div>
    </Modal>
  );
}

function HeadsetIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <path d="M18 19c0 1.1-.9 2-2 2h-3" />
      <rect x="2" y="13" width="4" height="7" rx="2" />
      <rect x="18" y="13" width="4" height="7" rx="2" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}
