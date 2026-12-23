import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  Check,
  Clock3,
  Crown,
  Download,
  Info,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Target,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { Avatar, Brand, Modal, RoleSwitcher, useToast } from "../components/UI";
import BranchSwitcher from "../components/BranchSwitcher";
import { compactMoney, downloadFile, formatClock, money, PAYMENT_LABELS, toCsv } from "../lib";
import { dataMode, type DataMode } from "../db/client";
import { fetchRegisteredClientsCount } from "../db/api";
import { useApp } from "../store";
import type { Order, PaymentMethod } from "../types";

const MONTH_LABELS = [
  "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
];

function startOfDay(date = new Date()): number {
  const value = new Date(date);
  value.setHours(0, 0, 0, 0);
  return value.getTime();
}

function startOfWeek(date = new Date()): number {
  const value = new Date(date);
  const offset = (value.getDay() + 6) % 7; // lunes como primer día
  value.setDate(value.getDate() - offset);
  value.setHours(0, 0, 0, 0);
  return value.getTime();
}

function startOfMonth(date = new Date()): number {
  const value = new Date(date);
  value.setDate(1);
  value.setHours(0, 0, 0, 0);
  return value.getTime();
}

/** El esquema actual no tiene un estado "cancelled"; se deja preparado por si
 *  se agrega en el futuro sin contarlo como venta. */
function isCancelled(order: Order): boolean {
  return (order.status as string) === "cancelled";
}

function sumTotals(orders: Order[]): number {
  return orders.reduce((sum, order) => sum + order.total, 0);
}

function monthKey(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${date.getMonth()}`;
}

function paidOrdersOf(orders: Order[]): Order[] {
  return orders.filter((order) => Boolean(order.paidAt) && !isCancelled(order));
}

function buildMonthlySeries(orders: Order[], monthsCount: number) {
  const now = new Date();
  const buckets = Array.from({ length: monthsCount }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (monthsCount - 1 - index), 1);
    return {
      key: `${date.getFullYear()}-${date.getMonth()}`,
      label: MONTH_LABELS[date.getMonth()],
      value: 0,
    };
  });
  const index = new Map(buckets.map((bucket) => [bucket.key, bucket]));
  for (const order of orders) {
    if (!order.paidAt) continue;
    const bucket = index.get(monthKey(order.paidAt));
    if (bucket) bucket.value += order.total;
  }
  return buckets;
}

function dataSourceLabel(mode: DataMode): string {
  return mode === "supabase" ? "Supabase" : "almacenamiento local";
}

export default function SuperAdminApp() {
  const { state, refreshData, storeInfo, activeBranch } = useApp();
  const { notify } = useToast();
  const [period, setPeriod] = useState<"6m" | "12m">("6m");
  const [projectionOpen, setProjectionOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [registeredClients, setRegisteredClients] = useState<number | null>(null);
  const [clientsChecked, setClientsChecked] = useState(dataMode !== "supabase");
  const [updatedAt, setUpdatedAt] = useState(() => Date.now());

  const loadRegisteredClients = useCallback(async () => {
    if (dataMode !== "supabase") {
      setRegisteredClients(null);
      setClientsChecked(true);
      return;
    }
    try {
      setRegisteredClients(await fetchRegisteredClientsCount());
    } catch {
      setRegisteredClients(null);
    } finally {
      setClientsChecked(true);
    }
  }, []);

  useEffect(() => {
    void loadRegisteredClients();
  }, [loadRegisteredClients]);

  // La vista se alimenta de los pedidos; si Realtime o una recarga los cambia,
  // la marca de "Actualizado" debe reflejarlo.
  useEffect(() => {
    setUpdatedAt(Date.now());
  }, [state.orders]);

  const paidOrders = useMemo(() => paidOrdersOf(state.orders), [state.orders]);
  const unpaidOrders = useMemo(
    () => state.orders.filter((order) => !order.paidAt && !isCancelled(order)),
    [state.orders],
  );
  const cancelledOrders = useMemo(
    () => state.orders.filter(isCancelled),
    [state.orders],
  );
  const completedOrders = useMemo(
    () => state.orders.filter((order) => !isCancelled(order) && order.status === "delivered"),
    [state.orders],
  );
  const pendingOrders = useMemo(
    () => state.orders.filter((order) => !isCancelled(order) && order.status !== "delivered"),
    [state.orders],
  );

  const totalSales = sumTotals(paidOrders);
  const pendingAmount = sumTotals(unpaidOrders);
  const salesToday = sumTotals(
    paidOrders.filter((order) => (order.paidAt ?? 0) >= startOfDay()),
  );
  const salesWeek = sumTotals(
    paidOrders.filter((order) => (order.paidAt ?? 0) >= startOfWeek()),
  );
  const salesMonth = sumTotals(
    paidOrders.filter((order) => (order.paidAt ?? 0) >= startOfMonth()),
  );
  const averageTicket = paidOrders.length
    ? Math.round(totalSales / paidOrders.length)
    : 0;

  const paymentBreakdown = useMemo(
    () =>
      (Object.keys(PAYMENT_LABELS) as PaymentMethod[])
        .map((method) => {
          const orders = paidOrders.filter((order) => order.paymentMethod === method);
          return { method, count: orders.length, amount: sumTotals(orders) };
        })
        .filter((row) => row.count > 0)
        .sort((a, b) => b.amount - a.amount),
    [paidOrders],
  );

  const transactions = useMemo(
    () =>
      [...paidOrders]
        .sort((a, b) => (b.paidAt ?? 0) - (a.paidAt ?? 0))
        .slice(0, 8),
    [paidOrders],
  );

  const clientsWithOrders = useMemo(() => {
    const keys = new Set<string>();
    for (const order of state.orders) {
      if (isCancelled(order)) continue;
      const key = order.phone.replace(/\D/g, "") || order.customerName.trim().toLowerCase();
      if (key) keys.add(key);
    }
    return keys.size;
  }, [state.orders]);
  const clientsCount = registeredClients ?? clientsWithOrders;
  const clientsLabel =
    registeredClients !== null
      ? "Clientes registrados"
      : clientsChecked
        ? "Clientes con pedidos"
        : "Clientes registrados";
  const clientsLabelOne =
    registeredClients !== null ? "Cliente registrado" : "Cliente con pedidos";
  const clientsNote =
    registeredClients !== null
      ? "Perfiles con rol cliente en Supabase."
      : dataMode === "supabase" && clientsChecked
        ? "No se pudo leer la tabla de perfiles; se cuentan teléfonos únicos con pedidos."
        : "Modo local: se cuentan teléfonos únicos con pedidos.";

  const repeatClients = useMemo(() => {
    const counts = new Map<string, number>();
    for (const order of paidOrders) {
      const key = order.phone.replace(/\D/g, "") || order.customerName.trim().toLowerCase();
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const returning = [...counts.values()].filter((value) => value > 1).length;
    return counts.size ? Math.round((returning / counts.size) * 100) : 0;
  }, [paidOrders]);

  const deliveredWithTime = completedOrders.filter(
    (order) => order.updatedAt > order.createdAt,
  );
  const averageDeliveryMinutes = deliveredWithTime.length
    ? Math.round(
        deliveredWithTime.reduce(
          (sum, order) => sum + (order.updatedAt - order.createdAt) / 60_000,
          0,
        ) / deliveredWithTime.length,
      )
    : 0;

  const completionRate = state.orders.length
    ? Math.round((completedOrders.length / state.orders.length) * 100)
    : 0;

  const reviewsAverage = state.reviews.length
    ? state.reviews.reduce((sum, review) => sum + review.rating, 0) / state.reviews.length
    : null;
  const availableProducts = state.products.filter((product) => product.available).length;

  const periodMonths = period === "6m" ? 6 : 12;
  const chartSeries = buildMonthlySeries(paidOrders, periodMonths);
  const chartTotal = chartSeries.reduce((sum, point) => sum + point.value, 0);
  const previousSeries = buildMonthlySeries(paidOrders, periodMonths * 2).slice(
    0,
    periodMonths,
  );
  const previousTotal = previousSeries.reduce((sum, point) => sum + point.value, 0);
  const chartDelta =
    previousTotal > 0
      ? Math.round(((chartTotal - previousTotal) / previousTotal) * 100)
      : null;

  const branchName = (activeBranch?.name ?? storeInfo.name).replace(
    /^DomiTacos\s+/i,
    "",
  );
  const branchSlug = branchName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  const downloadExecutiveReport = () => {
    const rows: Array<Array<string | number>> = [
      ["Reporte ejecutivo DomiTacos", new Date().toLocaleString("es-CO")],
      ["Sucursal", branchName],
      ["Fuente de datos", dataSourceLabel(dataMode)],
      [],
      ["Indicador", "Valor"],
      ["Ventas del día (cobradas)", money(salesToday)],
      ["Ventas de la semana (cobradas)", money(salesWeek)],
      ["Ventas del mes (cobradas)", money(salesMonth)],
      ["Ventas totales (cobradas)", money(totalSales)],
      ["Por cobrar (pedidos sin pago)", money(pendingAmount)],
      ["Ticket promedio", money(averageTicket)],
      ["Pedidos totales", state.orders.length],
      ["Pedidos pendientes", pendingOrders.length],
      ["Pedidos completados", completedOrders.length],
      ["Pedidos cancelados", cancelledOrders.length],
      [clientsLabel, clientsCount],
      ["Productos disponibles", `${availableProducts} de ${state.products.length}`],
      ["Reseñas", state.reviews.length],
      [],
      ["Método de pago", "Cobros", "Ingresos"],
      ...paymentBreakdown.map((row) => [
        PAYMENT_LABELS[row.method],
        row.count,
        row.amount,
      ]),
      [],
      ["Últimas transacciones", "Código", "Cliente", "Fecha", "Método", "Total"],
      ...transactions.map((order) => [
        order.code,
        order.customerName,
        new Date(order.paidAt ?? order.createdAt).toLocaleString("es-CO"),
        PAYMENT_LABELS[order.paymentMethod],
        order.total,
      ]),
    ];
    downloadFile(
      `domitacos-reporte-${branchSlug || "sede"}-${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv(rows),
    );
    notify("Reporte con datos reales descargado en CSV");
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData();
      await loadRegisteredClients();
      setUpdatedAt(Date.now());
      notify(
        `Datos de ${branchName} actualizados desde la base de datos`,
        "info",
      );
    } catch {
      notify("No se pudieron actualizar los datos. Revisa la conexión.", "error");
    } finally {
      setRefreshing(false);
    }
  };

  const kpis = [
    {
      label: "Ventas de hoy",
      value: compactMoney(salesToday),
      detail: (() => {
        const count = paidOrders.filter(
          (order) => (order.paidAt ?? 0) >= startOfDay(),
        ).length;
        return `${count} ${count === 1 ? "cobro registrado" : "cobros registrados"}`;
      })(),
      icon: <Wallet size={19} />,
      tone: "red",
    },
    {
      label: "Ventas de la semana",
      value: compactMoney(salesWeek),
      detail: "Desde el lunes, solo pedidos cobrados",
      icon: <CalendarDays size={19} />,
      tone: "orange",
    },
    {
      label: "Ventas del mes",
      value: compactMoney(salesMonth),
      detail: "Mes calendario en curso",
      icon: <TrendingUp size={19} />,
      tone: "green",
    },
    {
      label: "Ventas totales",
      value: compactMoney(totalSales),
      detail: `${paidOrders.length} ${
        paidOrders.length === 1 ? "transacción histórica" : "transacciones históricas"
      }`,
      icon: <BarChart3 size={19} />,
      tone: "blue",
    },
  ] as const;

  const maxComparison = Math.max(totalSales, pendingAmount, 1);

  return (
    <div className="super-app">
      <header className="super-topbar">
        <div className="super-topbar__left">
          <Brand />
          <span className="super-admin-pill">
            <Crown size={12} /> Superadministrador
          </span>
        </div>
        <div className="super-topbar__right">
          <span className="super-view-label">Datos del negocio</span>
          <BranchSwitcher />
          <RoleSwitcher tone="light" />
          <div className="super-user">
            <Avatar name="Alejandra Ríos" size="sm" tone="dark" />
            <span>
              <strong>Alejandra Ríos</strong>
              <small>Dirección general</small>
            </span>
          </div>
        </div>
      </header>

      <main className="super-content">
        <div className="super-page-head">
          <div>
            <span className="eyebrow eyebrow--small">
              {dataMode === "supabase" ? "Registros de Supabase" : "Registros locales"} ·{" "}
              Sede {branchName} ·{" "}
              {new Date().toLocaleDateString("es-CO", {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </span>
            <h1>El negocio, <em>con datos reales.</em></h1>
            <p>
              Estadísticas de <strong>{branchName}</strong>. Los pedidos sin cobro no se
              cuentan como venta. Cambia de sucursal arriba para comparar cada sede.
            </p>
          </div>
          <button
            type="button"
            className="super-refresh"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
          >
            <RefreshCw size={15} className={refreshing ? "spin" : ""} />
            {refreshing ? "Actualizando…" : "Actualizar datos"}
          </button>
        </div>

        <section className="super-hero">
          <div className="super-hero__glow" />
          <div className="super-hero__grid" />
          <div className="super-hero__copy">
            <span className="super-hero__eyebrow">
              <span className="live-dot" /> Fuente: {dataSourceLabel(dataMode)}
            </span>
            <h2>
              Decisiones con los números
              <br />
              <em>que sí existen.</em>
            </h2>
            <p>
              Esta vista no usa cifras de demostración. Cada peso proviene de un pedido
              con pago registrado y cada pedido se cuenta una sola vez.
            </p>
            <button type="button" className="btn btn--cream" onClick={downloadExecutiveReport}>
              <Download size={16} />
              Descargar reporte real
            </button>
          </div>
          <div className="super-hero__impact">
            <div className="super-hero__impact-main">
              <span>Ingresos cobrados</span>
              <strong>{compactMoney(totalSales)}</strong>
              <small>
                {paidOrders.length}{" "}
                {paidOrders.length === 1 ? "transacción pagada" : "transacciones pagadas"}
              </small>
            </div>
            <div className="super-hero__compare">
              <div>
                <span>Cobrado</span>
                <strong>{compactMoney(totalSales)}</strong>
                <i>
                  <span style={{ width: `${(totalSales / maxComparison) * 100}%` }} />
                </i>
              </div>
              <div>
                <span>Por cobrar</span>
                <strong>{compactMoney(pendingAmount)}</strong>
                <i>
                  <span style={{ width: `${(pendingAmount / maxComparison) * 100}%` }} />
                </i>
              </div>
            </div>
            <div className="super-hero__foot">
              <span>
                <Users size={14} /> {clientsCount}{" "}
                {clientsCount === 1
                  ? clientsLabelOne.toLowerCase()
                  : clientsLabel.toLowerCase()}
              </span>
              <span>
                <Star size={14} fill="currentColor" />{" "}
                {reviewsAverage === null
                  ? "Sin reseñas"
                  : `${reviewsAverage.toFixed(1)} de satisfacción`}
              </span>
            </div>
          </div>
        </section>

        <div className="super-kpi-grid">
          {kpis.map((kpi) => (
            <div className={`super-kpi super-kpi--${kpi.tone}`} key={kpi.label}>
              <div className="super-kpi__head">
                <span className="super-kpi__icon">{kpi.icon}</span>
              </div>
              <span className="super-kpi__label">{kpi.label}</span>
              <strong>{kpi.value}</strong>
              <span className="super-kpi__before">{kpi.detail}</span>
            </div>
          ))}
        </div>

        <div className="super-grid">
          <section className="panel super-chart-panel">
            <div className="panel__head">
              <div>
                <span className="panel__eyebrow">Evolución</span>
                <h2>Ingresos cobrados por mes</h2>
              </div>
              <div className="segmented">
                <button
                  type="button"
                  className={period === "6m" ? "is-active" : ""}
                  onClick={() => setPeriod("6m")}
                >
                  6 meses
                </button>
                <button
                  type="button"
                  className={period === "12m" ? "is-active" : ""}
                  onClick={() => setPeriod("12m")}
                >
                  12 meses
                </button>
              </div>
            </div>
            <div className="super-chart-summary">
              <div>
                <strong>{compactMoney(chartTotal)}</strong>
                {chartDelta === null ? (
                  <span className="trend">
                    <Info size={14} /> Sin período anterior comparable
                  </span>
                ) : (
                  <span
                    className={`trend ${
                      chartDelta >= 0 ? "trend--positive" : "trend--negative"
                    }`}
                  >
                    <ArrowUpRight size={14} /> {chartDelta >= 0 ? "+" : ""}
                    {chartDelta}% vs. período anterior
                  </span>
                )}
              </div>
              <span>
                <i className="legend-dot legend-dot--primary" /> Pagos registrados
              </span>
            </div>
            {chartTotal > 0 ? (
              <RevenueChart data={chartSeries} />
            ) : (
              <div className="super-empty">
                <BarChart3 size={22} />
                <strong>Aún no hay pagos en este período</strong>
                <span>
                  Cuando el equipo cobre un pedido, aparecerá aquí con su fecha de pago.
                </span>
              </div>
            )}
            <div className="super-chart-note">
              <Info size={14} />
              <span>
                Suma de <strong>total</strong> por fecha de pago. No incluye pedidos
                pendientes de cobro ni pedidos cancelados.
              </span>
            </div>
          </section>

          <section className="panel effectiveness-panel">
            <div className="panel__head">
              <div>
                <span className="panel__eyebrow">Operación</span>
                <h2>Estado de los pedidos</h2>
              </div>
              <span className="super-badge">
                <span className="live-dot" /> {state.orders.length} registros
              </span>
            </div>
            <div className="effectiveness-ring">
              <svg viewBox="0 0 140 140" aria-hidden="true">
                <circle
                  cx="70"
                  cy="70"
                  r="55"
                  fill="none"
                  stroke="rgba(29,20,16,.08)"
                  strokeWidth="12"
                />
                <circle
                  cx="70"
                  cy="70"
                  r="55"
                  fill="none"
                  stroke="#A63D32"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray="345.6"
                  strokeDashoffset={345.6 * (1 - completionRate / 100)}
                  transform="rotate(-90 70 70)"
                />
              </svg>
              <div>
                <strong>{completionRate}%</strong>
                <span>pedidos completados</span>
              </div>
            </div>
            <div className="effectiveness-list">
              <div>
                <span><ShoppingBag size={14} /> Pedidos totales</span>
                <strong>{state.orders.length}</strong>
              </div>
              <div>
                <span><Clock3 size={14} /> Pendientes</span>
                <strong>{pendingOrders.length}</strong>
              </div>
              <div>
                <span><Check size={14} /> Completados</span>
                <strong>{completedOrders.length}</strong>
              </div>
              <div>
                <span><Info size={14} /> Cancelados</span>
                <strong>{cancelledOrders.length}</strong>
              </div>
              <div>
                <span><Target size={14} /> Ticket promedio</span>
                <strong>{money(averageTicket)}</strong>
              </div>
            </div>
            <div className="effectiveness-note">
              <Info size={14} />
              <span>
                El esquema actual no maneja un estado de cancelación. Si se agrega,
                estos pedidos no se sumarán a las ventas.
              </span>
            </div>
          </section>
        </div>

        <div className="super-grid super-grid--bottom">
          <section className="panel comparison-panel">
            <div className="panel__head">
              <div>
                <span className="panel__eyebrow">Cobros</span>
                <h2>Ingresos por método de pago</h2>
              </div>
              <span className="comparison-legend">
                <i className="legend-dot legend-dot--primary" /> Solo pagos registrados
              </span>
            </div>
            {paymentBreakdown.length > 0 ? (
              <div className="comparison-table">
                <div className="comparison-head">
                  <span>Método</span>
                  <span>Cobros</span>
                  <span>Ingresos</span>
                  <span>%</span>
                </div>
                {paymentBreakdown.map((row) => (
                  <div className="comparison-row" key={row.method}>
                    <span className="comparison-row__label">{PAYMENT_LABELS[row.method]}</span>
                    <span>{row.count}</span>
                    <span>
                      <strong>{money(row.amount)}</strong>
                      <i className="comparison-bar">
                        <span
                          style={{
                            width: `${totalSales ? (row.amount / totalSales) * 100 : 0}%`,
                          }}
                        />
                      </i>
                    </span>
                    <span className="comparison-up">
                      {totalSales ? Math.round((row.amount / totalSales) * 100) : 0}%
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="super-empty super-empty--compact">
                <Wallet size={22} />
                <strong>Sin cobros registrados</strong>
                <span>Los ingresos aparecerán cuando se cobre el primer pedido.</span>
              </div>
            )}
            <div className="comparison-foot">
              <Info size={14} />
              Total cobrado: {money(totalSales)} · Por cobrar: {money(pendingAmount)}
            </div>
          </section>

          <section className="panel changes-panel">
            <div className="panel__head">
              <div>
                <span className="panel__eyebrow">Movimientos</span>
                <h2>Historial de transacciones</h2>
              </div>
            </div>
            {transactions.length > 0 ? (
              <div className="super-transactions">
                {transactions.map((order) => (
                  <div className="super-transaction" key={order.id}>
                    <span className="super-transaction__icon">
                      <Wallet size={15} />
                    </span>
                    <div className="super-transaction__copy">
                      <strong>{order.code} · {order.customerName}</strong>
                      <small>
                        {new Date(order.paidAt ?? order.createdAt).toLocaleString("es-CO", {
                          day: "2-digit",
                          month: "short",
                          hour: "numeric",
                          minute: "2-digit",
                        })}{" "}
                        · {PAYMENT_LABELS[order.paymentMethod]}
                      </small>
                    </div>
                    <strong className="super-transaction__amount">{money(order.total)}</strong>
                  </div>
                ))}
              </div>
            ) : (
              <div className="super-empty super-empty--compact">
                <Clock3 size={22} />
                <strong>Aún no hay transacciones</strong>
                <span>El historial se llena con pedidos que tengan pago registrado.</span>
              </div>
            )}
            <div className="changes-cta">
              <div>
                <span className="changes-cta__icon"><Info size={18} /></span>
                <span>
                  <strong>
                    {transactions.length
                      ? `Mostrando ${transactions.length} de ${paidOrders.length} pagos`
                      : "Sin pagos para mostrar"}
                  </strong>
                  <small>Ordenados del más reciente al más antiguo.</small>
                </span>
              </div>
            </div>
          </section>
        </div>

        <section className="panel super-business-panel">
          <div className="panel__head">
            <div>
              <span className="panel__eyebrow">Indicadores</span>
              <h2>Pedidos, clientes y menú</h2>
            </div>
            <span className="super-badge">
              <Store size={12} /> {dataSourceLabel(dataMode)}
            </span>
          </div>
          <div className="super-stat-grid">
            <div>
              <small>Pedidos totales</small>
              <strong>{state.orders.length}</strong>
              <span>Histórico cargado</span>
            </div>
            <div>
              <small>Pedidos pendientes</small>
              <strong>{pendingOrders.length}</strong>
              <span>Sin entregar</span>
            </div>
            <div>
              <small>Pedidos completados</small>
              <strong>{completedOrders.length}</strong>
              <span>Entregados o servidos</span>
            </div>
            <div>
              <small>Pedidos cancelados</small>
              <strong>{cancelledOrders.length}</strong>
              <span>Estado no contemplado hoy</span>
            </div>
            <div>
              <small>{clientsLabel}</small>
              <strong>{clientsCount}</strong>
              <span>{clientsNote}</span>
            </div>
            <div>
              <small>Productos disponibles</small>
              <strong>{availableProducts} / {state.products.length}</strong>
              <span>Menú cargado desde la fuente</span>
            </div>
            <div>
              <small>Reseñas registradas</small>
              <strong>{state.reviews.length}</strong>
              <span>
                {reviewsAverage === null
                  ? "Sin promedio todavía"
                  : `Promedio ${reviewsAverage.toFixed(1)} / 5`}
              </span>
            </div>
            <div>
              <small>Equipo registrado</small>
              <strong>{state.staff.length}</strong>
              <span>Personal en la fuente de datos</span>
            </div>
          </div>
          <div className="comparison-foot">
            <Info size={14} />
            {registeredClients !== null
              ? "Clientes registrados: perfiles con rol cliente en Supabase (las sesiones anónimas también crean un perfil)."
              : "Clientes con pedidos: teléfonos únicos en pedidos no cancelados; los perfiles registrados no están disponibles en esta fuente."}{" "}
            Tiempo promedio de entrega (aprox.):{" "}
            {averageDeliveryMinutes > 0 ? `${averageDeliveryMinutes} min` : "sin datos"} ·
            Recompra: {repeatClients}%. Histórico: hasta 2.000 pedidos (límite
            actual de la consulta).
          </div>
        </section>

        <footer className="super-footer">
          <span>DomiTacos · Panel de superadministración</span>
          <span>
            <span className="live-dot" /> Actualizado {formatClock(updatedAt)} · Fuente:{" "}
            {dataSourceLabel(dataMode)}
          </span>
        </footer>
      </main>

      <ModalProjection
        open={projectionOpen}
        branchName={branchName}
        onClose={() => setProjectionOpen(false)}
        onDownload={() => {
          const rows: Array<Array<string | number>> = [
            ["Proyección de expansión DomiTacos", new Date().toLocaleDateString("es-CO")],
            ["Tipo de dato", "Estimación financiera, no un registro histórico"],
            ["Inversión inicial", "$180.000.000"],
            ["Ventas proyectadas por mes", "$58.000.000"],
            ["Punto de equilibrio", "7 meses"],
            ["Pedidos mensuales para break-even", 1400],
            ["Sucursal propuesta", "Chía, Cundinamarca"],
          ];
          downloadFile("domitacos-proyeccion.csv", toCsv(rows));
          notify("Proyección descargada en CSV");
        }}
      />
    </div>
  );
}

function ModalProjection({
  open,
  branchName,
  onClose,
  onDownload,
}: {
  open: boolean;
  branchName: string;
  onClose: () => void;
  onDownload: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      className="projection-modal"
      label="Proyección de expansión"
    >
      <div className="projection-head">
        <span className="projection-head__icon">
          <Target size={22} />
        </span>
        <div>
          <span className="eyebrow eyebrow--small">Proyección de expansión</span>
          <h2>Segunda sucursal DomiTacos</h2>
          <p>
            Modelo financiero <strong>estimado</strong>. No son cifras históricas ni
            estadísticas de la operación actual.
          </p>
        </div>
      </div>

      <div className="projection-kpis">
        <div>
          <small>Inversión inicial</small>
          <strong>$180M</strong>
          <span>Adecuación, equipo y marca</span>
        </div>
        <div>
          <small>Ventas proyectadas</small>
          <strong>$58M / mes</strong>
          <span>Escenario conservador</span>
        </div>
        <div>
          <small>Punto de equilibrio</small>
          <strong>7 meses</strong>
          <span>Con 1.400 pedidos/mes</span>
        </div>
      </div>

      <div className="projection-timeline">
        <span>Hoy</span>
        <i />
        <span>Mes 1–2<br /><small>Adecuación</small></span>
        <i />
        <span>Mes 3<br /><small>Apertura</small></span>
        <i />
        <span>Mes 7<br /><small>Break-even</small></span>
        <i />
        <span>Mes 12<br /><small>Rentabilidad</small></span>
      </div>

      <div className="projection-branches">
        <article>
          <span className="projection-branches__icon"><Store size={17} /></span>
          <div>
            <strong>{branchName} · actual</strong>
            <small>12 mesas · salón, terraza y barra</small>
          </div>
          <span className="projection-branches__tag">Operando</span>
        </article>
        <article>
          <span className="projection-branches__icon projection-branches__icon--next">
            <Sparkles size={17} />
          </span>
          <div>
            <strong>Sucursal Norte · Chía</strong>
            <small>16 mesas · cocina centralizada</small>
          </div>
          <span className="projection-branches__tag projection-branches__tag--next">
            Proyectada
          </span>
        </article>
      </div>

      <div className="projection-actions">
        <button type="button" className="btn btn--ghost" onClick={onClose}>
          Cerrar
        </button>
        <button type="button" className="btn btn--primary" onClick={onDownload}>
          <Download size={15} />
          Descargar proyección
        </button>
      </div>
    </Modal>
  );
}

function RevenueChart({
  data,
}: {
  data: Array<{ label: string; value: number }>;
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const width = 760;
  const height = 250;
  const padX = 16;
  const padY = 22;
  const max = Math.max(...data.map((point) => point.value), 1) * 1.15;
  const xFor = (index: number) =>
    data.length <= 1
      ? width / 2
      : padX + (index / (data.length - 1)) * (width - padX * 2);
  const yFor = (value: number) =>
    height - padY - (value / max) * (height - padY * 2);
  const points = data.map((point, index) => [xFor(index), yFor(point.value)] as const);
  const smooth = (pts: ReadonlyArray<readonly [number, number]>) =>
    pts.reduce((path, point, index) => {
      if (index === 0) return `M ${point[0]} ${point[1]}`;
      const previous = pts[index - 1];
      const controlX = (previous[0] + point[0]) / 2;
      return `${path} C ${controlX} ${previous[1]}, ${controlX} ${point[1]}, ${point[0]} ${point[1]}`;
    }, "");
  const linePath = smooth(points);
  const areaPath = `${linePath} L ${points[points.length - 1][0]} ${height - padY} L ${points[0][0]} ${height - padY} Z`;
  const activePoint = activeIndex === null ? null : points[activeIndex];
  const tooltipWidth = 156;
  const tooltipHeight = 52;
  const tooltipX =
    activePoint === null
      ? 0
      : Math.max(
          padX,
          Math.min(activePoint[0] - tooltipWidth / 2, width - padX - tooltipWidth),
        );
  const tooltipY =
    activePoint === null
      ? 0
      : activePoint[1] > padY + tooltipHeight + 12
        ? activePoint[1] - tooltipHeight - 12
        : activePoint[1] + 14;

  return (
    <div className="growth-chart">
      <div className="growth-chart__y">
        {[1, 0.75, 0.5, 0.25, 0].map((factor) => (
          <span key={factor}>{compactMoney(max * factor)}</span>
        ))}
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label="Ingresos cobrados por mes"
      >
        <defs>
          <linearGradient id="super-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#A63D32" stopOpacity=".22" />
            <stop offset="100%" stopColor="#A63D32" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.2, 0.4, 0.6, 0.8].map((line) => (
          <line
            key={line}
            x1={padX}
            x2={width - padX}
            y1={padY + line * (height - padY * 2)}
            y2={padY + line * (height - padY * 2)}
            stroke="rgba(29,20,16,.07)"
            strokeDasharray="3 5"
          />
        ))}
        <path d={areaPath} fill="url(#super-area)" />
        <path d={linePath} fill="none" stroke="#A63D32" strokeWidth="3" strokeLinecap="round" />
        {points.map(([x, y], index) => (
          <circle
            key={index}
            cx={x}
            cy={y}
            r={3}
            fill="#fff8ef"
            stroke="#A63D32"
            strokeWidth={2}
          />
        ))}
        {data.map((point, index) => {
          const x = xFor(index);
          const targetWidth = Math.max(28, ((width - padX * 2) / data.length) * 0.72);
          return (
            <rect
              key={`${point.label}-${index}`}
              className="chart-hover-target chart-hover-target--growth"
              x={x - targetWidth / 2}
              y={padY}
              width={targetWidth}
              height={height - padY * 2}
              role="button"
              tabIndex={0}
              aria-label={`${point.label}: ${money(point.value)}`}
              onPointerEnter={() => setActiveIndex(index)}
              onPointerLeave={(event) => {
                if (event.pointerType === "mouse") setActiveIndex(null);
              }}
              onFocus={() => setActiveIndex(index)}
              onBlur={() => setActiveIndex(null)}
              onClick={() => setActiveIndex(index)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setActiveIndex(index);
                }
              }}
            />
          );
        })}
        {activeIndex !== null && activePoint && (
          <g
            className="growth-chart__hover-tooltip"
            transform={`translate(${tooltipX} ${tooltipY})`}
            aria-hidden="true"
            pointerEvents="none"
          >
            <rect width={tooltipWidth} height={tooltipHeight} rx="8" />
            <text x="11" y="17" className="growth-chart__hover-label">
              {data[activeIndex].label}
            </text>
            <text x="11" y="37">Cobrado · {money(data[activeIndex].value)}</text>
          </g>
        )}
      </svg>
      <div className="growth-chart__x">
        {data.map((point, index) => (
          <span key={`${point.label}-${index}`}>{point.label}</span>
        ))}
      </div>
    </div>
  );
}
