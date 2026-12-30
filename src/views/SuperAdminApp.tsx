import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  BarChart3,
  Bike,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  CreditCard,
  Crown,
  Download,
  Filter,
  Info,
  MapPin,
  Phone,
  PieChart,
  ReceiptText,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Target,
  TrendingUp,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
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
const WEEKDAY_LABELS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const WEEKDAY_FULL = [
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
  "Domingo",
];
const DAY_MS = 86_400_000;
const TRANSACTIONS_PAGE_SIZE = 8;

type RangePreset = "today" | "7d" | "30d" | "month" | "year" | "all" | "custom";

const RANGE_PRESETS: Array<{ id: RangePreset; label: string }> = [
  { id: "today", label: "Hoy" },
  { id: "7d", label: "7 días" },
  { id: "30d", label: "30 días" },
  { id: "month", label: "Este mes" },
  { id: "year", label: "Este año" },
  { id: "all", label: "Todo" },
  { id: "custom", label: "Personalizado" },
];

interface DateRange {
  preset: RangePreset;
  start: number | null;
  end: number | null;
  label: string;
}

interface SalesPoint {
  label: string;
  fullLabel: string;
  value: number;
}

function startOfDay(date = new Date()): number {
  const value = new Date(date);
  value.setHours(0, 0, 0, 0);
  return value.getTime();
}

function startOfMonth(date = new Date()): number {
  const value = new Date(date);
  value.setDate(1);
  value.setHours(0, 0, 0, 0);
  return value.getTime();
}

function parseDateInput(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return null;
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function toDateInput(timestamp: number): string {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function formatShortDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString("es-CO", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatHourLabel(hour: number): string {
  const suffix = hour < 12 ? "a.m." : "p.m.";
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour12} ${suffix}`;
}

function serviceLabel(service: "delivery" | "dine_in"): string {
  return service === "dine_in" ? "En mesa" : "A domicilio";
}

function buildDateRange(
  preset: RangePreset,
  customFrom: string,
  customTo: string,
  now = Date.now(),
): DateRange {
  const today = startOfDay(new Date(now));
  const tomorrow = today + DAY_MS;
  const current = new Date(now);

  switch (preset) {
    case "today":
      return { preset, start: today, end: tomorrow, label: "Hoy" };
    case "7d":
      return {
        preset,
        start: today - 6 * DAY_MS,
        end: tomorrow,
        label: "Últimos 7 días",
      };
    case "30d":
      return {
        preset,
        start: today - 29 * DAY_MS,
        end: tomorrow,
        label: "Últimos 30 días",
      };
    case "month":
      return {
        preset,
        start: startOfMonth(current),
        end: new Date(current.getFullYear(), current.getMonth() + 1, 1).getTime(),
        label: "Este mes",
      };
    case "year":
      return {
        preset,
        start: new Date(current.getFullYear(), 0, 1).getTime(),
        end: new Date(current.getFullYear() + 1, 0, 1).getTime(),
        label: "Este año",
      };
    case "all":
      return { preset, start: null, end: null, label: "Todo el histórico" };
    case "custom": {
      let start = parseDateInput(customFrom);
      let end = parseDateInput(customTo);
      if (start !== null && end !== null && start > end) {
        [start, end] = [end, start];
      }
      const endExclusive = end === null ? null : end + DAY_MS;
      const label =
        start !== null && end !== null
          ? `${formatShortDate(start)} – ${formatShortDate(end)}`
          : start !== null
            ? `Desde ${formatShortDate(start)}`
            : end !== null
              ? `Hasta ${formatShortDate(end)}`
              : "Personalizado";
      return { preset, start, end: endExclusive, label };
    }
  }
}

function previousRangeOf(range: DateRange): { start: number; end: number } | null {
  if (range.start === null || range.end === null) return null;
  const duration = range.end - range.start;
  if (duration <= 0) return null;
  return { start: range.start - duration, end: range.start };
}

function inRange(
  timestamp: number,
  range: { start: number | null; end: number | null },
): boolean {
  if (range.start !== null && timestamp < range.start) return false;
  if (range.end !== null && timestamp >= range.end) return false;
  return true;
}

/** El esquema actual no tiene un estado "cancelled"; se deja preparado por si
 *  se agrega en el futuro sin contarlo como venta. */
function isCancelled(order: Order): boolean {
  return (order.status as string) === "cancelled";
}

function sumTotals(orders: Order[]): number {
  return orders.reduce((sum, order) => sum + order.total, 0);
}

function paidOrdersOf(orders: Order[]): Order[] {
  return orders.filter((order) => Boolean(order.paidAt) && !isCancelled(order));
}

function buildSalesSeries(
  paidOrders: Order[],
  range: DateRange,
): { points: SalesPoint[]; granularityLabel: string } {
  const scoped = paidOrders.filter(
    (order): order is Order & { paidAt: number } =>
      typeof order.paidAt === "number" && inRange(order.paidAt, range),
  );
  const now = Date.now();
  const todayStart = startOfDay(new Date(now));
  const firstPaid = scoped.length
    ? Math.min(...scoped.map((order) => order.paidAt))
    : null;
  const lastPaid = scoped.length
    ? Math.max(...scoped.map((order) => order.paidAt))
    : null;

  let effectiveStart: number;
  let effectiveEnd: number;
  if (range.start !== null && range.end !== null) {
    effectiveStart = range.start;
    effectiveEnd = range.end;
  } else {
    effectiveStart =
      range.start ??
      (firstPaid !== null ? startOfDay(new Date(firstPaid)) : todayStart - 29 * DAY_MS);
    effectiveEnd =
      range.end ??
      (lastPaid !== null
        ? startOfDay(new Date(lastPaid)) + DAY_MS
        : todayStart + DAY_MS);
  }
  if (effectiveEnd <= effectiveStart) effectiveEnd = effectiveStart + DAY_MS;
  const duration = effectiveEnd - effectiveStart;

  let granularity: "hour" | "day" | "month";
  if (range.preset === "today") granularity = "hour";
  else if (
    range.preset === "7d" ||
    range.preset === "30d" ||
    range.preset === "month"
  ) {
    granularity = "day";
  } else if (range.preset === "year") {
    granularity = "month";
  } else {
    granularity =
      duration <= DAY_MS ? "hour" : duration <= 62 * DAY_MS ? "day" : "month";
  }

  if (granularity === "hour") {
    const day = new Date(effectiveStart);
    day.setHours(0, 0, 0, 0);
    const dayStart = day.getTime();
    const points: SalesPoint[] = Array.from({ length: 24 }, (_, hour) => ({
      label: hour % 3 === 0 ? formatHourLabel(hour) : "",
      fullLabel: `${formatShortDate(dayStart)} · ${formatHourLabel(hour)}`,
      value: 0,
    }));
    for (const order of scoped) {
      const date = new Date(order.paidAt);
      if (startOfDay(date) === dayStart) {
        points[date.getHours()].value += order.total;
      }
    }
    return { points, granularityLabel: "Por hora" };
  }

  if (granularity === "day") {
    const startDay = startOfDay(new Date(effectiveStart));
    const endDay = startOfDay(new Date(effectiveEnd - 1)) + DAY_MS;
    const dayCount = Math.max(1, Math.round((endDay - startDay) / DAY_MS));
    const step = dayCount <= 7 ? 1 : Math.ceil(dayCount / 8);
    const points: SalesPoint[] = [];
    const indexByKey = new Map<string, number>();
    for (let i = 0; i < dayCount; i += 1) {
      const timestamp = startDay + i * DAY_MS;
      const date = new Date(timestamp);
      const weekday = WEEKDAY_LABELS[(date.getDay() + 6) % 7];
      const dayMonth = `${date.getDate()} ${MONTH_LABELS[date.getMonth()].toLowerCase()}`;
      const showLabel = i === 0 || i === dayCount - 1 || i % step === 0;
      const label =
        dayCount <= 7 ? `${weekday} ${date.getDate()}` : showLabel ? dayMonth : "";
      const fullLabel = `${weekday}, ${formatShortDate(timestamp)}`;
      indexByKey.set(`${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`, points.length);
      points.push({ label, fullLabel, value: 0 });
    }
    for (const order of scoped) {
      const date = new Date(order.paidAt);
      const index = indexByKey.get(
        `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`,
      );
      if (index !== undefined) points[index].value += order.total;
    }
    return { points, granularityLabel: "Por día" };
  }

  const startDate = new Date(effectiveStart);
  const endDate = new Date(effectiveEnd - 1);
  const firstMonth = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
  const lastMonth = new Date(endDate.getFullYear(), endDate.getMonth(), 1);
  const monthCount =
    (lastMonth.getFullYear() - firstMonth.getFullYear()) * 12 +
    (lastMonth.getMonth() - firstMonth.getMonth()) +
    1;
  const safeCount = Math.max(1, monthCount);
  const step = safeCount <= 12 ? 1 : Math.ceil(safeCount / 8);
  const spansYears = firstMonth.getFullYear() !== lastMonth.getFullYear();
  const points: SalesPoint[] = [];
  const indexByKey = new Map<string, number>();
  for (let i = 0; i < safeCount; i += 1) {
    const date = new Date(firstMonth.getFullYear(), firstMonth.getMonth() + i, 1);
    const month = date.getMonth();
    const year = date.getFullYear();
    const showLabel = i === 0 || i === safeCount - 1 || i % step === 0;
    const baseLabel = MONTH_LABELS[month];
    const label = !showLabel
      ? ""
      : spansYears || safeCount > 12
        ? `${baseLabel} ${String(year).slice(-2)}`
        : baseLabel;
    indexByKey.set(`${year}-${month}`, points.length);
    points.push({
      label,
      fullLabel: `${baseLabel} ${year}`,
      value: 0,
    });
  }
  for (const order of scoped) {
    const date = new Date(order.paidAt);
    const index = indexByKey.get(`${date.getFullYear()}-${date.getMonth()}`);
    if (index !== undefined) points[index].value += order.total;
  }
  return { points, granularityLabel: "Por mes" };
}

function dataSourceLabel(mode: DataMode): string {
  return mode === "supabase" ? "Supabase" : "almacenamiento local";
}

function buildPageItems(
  currentPage: number,
  totalPages: number,
): Array<number | "gap"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }
  const pages = new Set<number>([1, totalPages, currentPage - 1, currentPage, currentPage + 1]);
  if (currentPage <= 3) {
    pages.add(2);
    pages.add(3);
    pages.add(4);
  }
  if (currentPage >= totalPages - 2) {
    pages.add(totalPages - 1);
    pages.add(totalPages - 2);
    pages.add(totalPages - 3);
  }
  const sorted = [...pages]
    .filter((page) => page >= 1 && page <= totalPages)
    .sort((a, b) => a - b);
  const items: Array<number | "gap"> = [];
  sorted.forEach((page, index) => {
    if (index > 0 && page - sorted[index - 1] > 1) items.push("gap");
    items.push(page);
  });
  return items;
}

export default function SuperAdminApp() {
  const { state, refreshData, storeInfo, activeBranch } = useApp();
  const { notify } = useToast();
  const [rangePreset, setRangePreset] = useState<RangePreset>("all");
  const [customFrom, setCustomFrom] = useState(() => toDateInput(startOfMonth()));
  const [customTo, setCustomTo] = useState(() => toDateInput(Date.now()));
  const [projectionOpen, setProjectionOpen] = useState(false);
  const [transactionPage, setTransactionPage] = useState(1);
  const [txQuery, setTxQuery] = useState("");
  const [txDate, setTxDate] = useState("");
  const [txWaiter, setTxWaiter] = useState("all");
  const [txService, setTxService] = useState<"all" | "dine_in" | "delivery">("all");
  const [txPayment, setTxPayment] = useState<PaymentMethod | "all">("all");
  const [selectedTransaction, setSelectedTransaction] = useState<Order | null>(null);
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
  const cancelledOrders = useMemo(
    () => state.orders.filter(isCancelled),
    [state.orders],
  );

  const range = useMemo(
    () => buildDateRange(rangePreset, customFrom, customTo),
    [rangePreset, customFrom, customTo],
  );

  // Al cambiar el rango global, el historial vuelve a la primera página y limpia
  // los filtros internos del panel de movimientos.
  useEffect(() => {
    setTransactionPage(1);
    setTxQuery("");
    setTxDate("");
    setTxWaiter("all");
    setTxService("all");
    setTxPayment("all");
  }, [rangePreset, customFrom, customTo]);

  const ordersInRange = useMemo(
    () =>
      state.orders.filter(
        (order) => !isCancelled(order) && inRange(order.createdAt, range),
      ),
    [state.orders, range],
  );
  const paidOrdersInRange = useMemo(
    () => paidOrders.filter((order) => inRange(order.paidAt ?? 0, range)),
    [paidOrders, range],
  );
  const unpaidOrdersInRange = useMemo(
    () => ordersInRange.filter((order) => !order.paidAt),
    [ordersInRange],
  );
  const completedOrdersInRange = useMemo(
    () => ordersInRange.filter((order) => order.status === "delivered"),
    [ordersInRange],
  );
  const pendingOrdersInRange = useMemo(
    () => ordersInRange.filter((order) => order.status !== "delivered"),
    [ordersInRange],
  );
  const cancelledOrdersInRange = useMemo(
    () => cancelledOrders.filter((order) => inRange(order.createdAt, range)),
    [cancelledOrders, range],
  );

  const totalSales = sumTotals(paidOrdersInRange);
  const pendingAmount = sumTotals(unpaidOrdersInRange);
  const averageTicket = paidOrdersInRange.length
    ? Math.round(totalSales / paidOrdersInRange.length)
    : 0;

  const previousRange = useMemo(() => previousRangeOf(range), [range]);
  const previousSales = useMemo(
    () =>
      previousRange
        ? sumTotals(
            paidOrders.filter((order) => inRange(order.paidAt ?? 0, previousRange)),
          )
        : null,
    [paidOrders, previousRange],
  );
  const salesDelta =
    previousSales !== null && previousSales > 0
      ? Math.round(((totalSales - previousSales) / previousSales) * 100)
      : null;

  const rangeDays =
    range.start !== null && range.end !== null
      ? Math.max(1, Math.round((range.end - range.start) / DAY_MS))
      : null;
  const dailyAverage =
    rangeDays && rangeDays > 1 ? Math.round(totalSales / rangeDays) : null;

  const paymentBreakdown = useMemo(
    () =>
      (Object.keys(PAYMENT_LABELS) as PaymentMethod[])
        .map((method) => {
          const orders = paidOrdersInRange.filter((order) => order.paymentMethod === method);
          return { method, count: orders.length, amount: sumTotals(orders) };
        })
        .filter((row) => row.count > 0)
        .sort((a, b) => b.amount - a.amount),
    [paidOrdersInRange],
  );

  const transactions = useMemo(
    () =>
      [...paidOrdersInRange].sort(
        (a, b) => (b.paidAt ?? 0) - (a.paidAt ?? 0),
      ),
    [paidOrdersInRange],
  );
  const transactionWaiters = useMemo(() => {
    const names = new Set<string>();
    let hasUnassigned = false;
    for (const order of transactions) {
      if (order.serviceType !== "dine_in") continue;
      const waiter = order.waiter?.trim();
      if (waiter) names.add(waiter);
      else hasUnassigned = true;
    }
    return {
      names: [...names].sort((a, b) => a.localeCompare(b, "es")),
      hasUnassigned,
    };
  }, [transactions]);

  const transactionPaymentMethods = useMemo(() => {
    const present = new Set(transactions.map((order) => order.paymentMethod));
    return (Object.keys(PAYMENT_LABELS) as PaymentMethod[]).filter((method) =>
      present.has(method),
    );
  }, [transactions]);

  const txDateStart = useMemo(() => parseDateInput(txDate), [txDate]);
  const hasActiveTransactionFilters =
    Boolean(txQuery.trim()) ||
    txDate !== "" ||
    txWaiter !== "all" ||
    txService !== "all" ||
    txPayment !== "all";

  const filteredTransactions = useMemo(() => {
    const query = txQuery.trim().toLowerCase();
    return transactions.filter((order) => {
      if (txService !== "all" && order.serviceType !== txService) return false;
      if (txPayment !== "all" && order.paymentMethod !== txPayment) return false;
      if (txWaiter !== "all") {
        if (order.serviceType !== "dine_in") return false;
        const waiter = order.waiter?.trim() ?? "";
        if (txWaiter === "__unassigned__") {
          if (waiter) return false;
        } else if (waiter !== txWaiter) {
          return false;
        }
      }
      if (txDateStart !== null) {
        const paidAt = order.paidAt ?? order.createdAt;
        if (paidAt < txDateStart || paidAt >= txDateStart + DAY_MS) return false;
      }
      if (query) {
        const haystack = `${order.code} ${order.customerName} ${order.phone}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [transactions, txQuery, txDateStart, txWaiter, txService, txPayment]);

  const transactionPageCount = Math.max(
    1,
    Math.ceil(filteredTransactions.length / TRANSACTIONS_PAGE_SIZE),
  );
  const safeTransactionPage = Math.min(transactionPage, transactionPageCount);
  const pagedTransactions = filteredTransactions.slice(
    (safeTransactionPage - 1) * TRANSACTIONS_PAGE_SIZE,
    safeTransactionPage * TRANSACTIONS_PAGE_SIZE,
  );
  const firstTransactionShown = filteredTransactions.length
    ? (safeTransactionPage - 1) * TRANSACTIONS_PAGE_SIZE + 1
    : 0;
  const lastTransactionShown = Math.min(
    safeTransactionPage * TRANSACTIONS_PAGE_SIZE,
    filteredTransactions.length,
  );

  // Al filtrar, el historial vuelve a la primera página.
  useEffect(() => {
    setTransactionPage(1);
  }, [txQuery, txDate, txWaiter, txService, txPayment]);

  // Si los datos refrescan y hay menos páginas, ajusta la página actual.
  useEffect(() => {
    setTransactionPage((page) => Math.min(page, transactionPageCount));
  }, [transactionPageCount]);

  const clearTransactionFilters = () => {
    setTxQuery("");
    setTxDate("");
    setTxWaiter("all");
    setTxService("all");
    setTxPayment("all");
  };

  const serviceBreakdown = useMemo(
    () =>
      (["dine_in", "delivery"] as const).map((service) => {
        const orders = paidOrdersInRange.filter((order) => order.serviceType === service);
        const amount = sumTotals(orders);
        return {
          service,
          count: orders.length,
          amount,
          share: totalSales ? Math.round((amount / totalSales) * 100) : 0,
        };
      }),
    [paidOrdersInRange, totalSales],
  );
  const dineInBreakdown = serviceBreakdown[0];
  const deliveryBreakdown = serviceBreakdown[1];

  const topProducts = useMemo(() => {
    const map = new Map<string, { name: string; quantity: number; revenue: number }>();
    for (const order of paidOrdersInRange) {
      for (const item of order.items) {
        const key = item.productId || item.name;
        const current = map.get(key) ?? { name: item.name, quantity: 0, revenue: 0 };
        current.quantity += item.quantity;
        current.revenue += item.price * item.quantity;
        map.set(key, current);
      }
    }
    return [...map.values()]
      .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)
      .slice(0, 6);
  }, [paidOrdersInRange]);
  const maxProductQuantity = Math.max(1, ...topProducts.map((product) => product.quantity));

  const categoryBreakdown = useMemo(() => {
    const productCategoryById = new Map(
      state.products.map((product) => [product.id, product.category]),
    );
    const productCategoryByName = new Map(
      state.products.map((product) => [product.name.trim().toLowerCase(), product.category]),
    );
    const map = new Map<string, { category: string; quantity: number; revenue: number }>();
    for (const order of paidOrdersInRange) {
      for (const item of order.items) {
        const category =
          productCategoryById.get(item.productId) ??
          productCategoryByName.get(item.name.trim().toLowerCase()) ??
          "Otros";
        const current = map.get(category) ?? { category, quantity: 0, revenue: 0 };
        current.quantity += item.quantity;
        current.revenue += item.price * item.quantity;
        map.set(category, current);
      }
    }
    const rows = [...map.values()].sort((a, b) => b.revenue - a.revenue);
    const itemsRevenue = rows.reduce((sum, row) => sum + row.revenue, 0);
    return { rows, itemsRevenue };
  }, [paidOrdersInRange, state.products]);

  const weekdayBreakdown = useMemo(() => {
    const buckets = WEEKDAY_LABELS.map((label, index) => ({
      label,
      fullLabel: WEEKDAY_FULL[index],
      count: 0,
      amount: 0,
    }));
    for (const order of paidOrdersInRange) {
      const dayIndex = (new Date(order.paidAt ?? 0).getDay() + 6) % 7;
      buckets[dayIndex].count += 1;
      buckets[dayIndex].amount += order.total;
    }
    return buckets;
  }, [paidOrdersInRange]);
  const maxWeekdayAmount = Math.max(1, ...weekdayBreakdown.map((day) => day.amount));
  const bestWeekday = weekdayBreakdown.reduce(
    (best, day) => (day.amount > best.amount ? day : best),
    weekdayBreakdown[0],
  );

  const peakHours = useMemo(() => {
    const map = new Map<number, { hour: number; count: number; amount: number }>();
    for (const order of paidOrdersInRange) {
      const hour = new Date(order.paidAt ?? 0).getHours();
      const current = map.get(hour) ?? { hour, count: 0, amount: 0 };
      current.count += 1;
      current.amount += order.total;
      map.set(hour, current);
    }
    return [...map.values()].sort((a, b) => b.amount - a.amount).slice(0, 6);
  }, [paidOrdersInRange]);
  const maxHourAmount = Math.max(1, ...peakHours.map((row) => row.amount));

  const { points: chartSeries, granularityLabel } = useMemo(
    () => buildSalesSeries(paidOrders, range),
    [paidOrders, range],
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

  const completionRate = ordersInRange.length
    ? Math.round((completedOrdersInRange.length / ordersInRange.length) * 100)
    : 0;

  const reviewsAverage = state.reviews.length
    ? state.reviews.reduce((sum, review) => sum + review.rating, 0) / state.reviews.length
    : null;
  const availableProducts = state.products.filter((product) => product.available).length;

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

  const handlePreset = (next: RangePreset) => {
    if (next === "custom" && range.start !== null && range.end !== null) {
      setCustomFrom(toDateInput(range.start));
      setCustomTo(toDateInput(range.end - 1));
    }
    setRangePreset(next);
  };

  const handleCustomFrom = (value: string) => {
    setCustomFrom(value);
    if (value && customTo && value > customTo) setCustomTo(value);
  };

  const handleCustomTo = (value: string) => {
    setCustomTo(value);
    if (value && customFrom && value < customFrom) setCustomFrom(value);
  };

  const downloadExecutiveReport = () => {
    const rows: Array<Array<string | number>> = [
      ["Reporte ejecutivo DomiTacos", new Date().toLocaleString("es-CO")],
      ["Sucursal", branchName],
      ["Fuente de datos", dataSourceLabel(dataMode)],
      ["Rango de fechas", range.label],
      [],
      ["Indicador", "Valor"],
      ["Ventas cobradas del período", money(totalSales)],
    ];
    if (previousSales !== null && previousSales > 0 && salesDelta !== null) {
      rows.push([
        "Variación vs. período anterior",
        `${salesDelta >= 0 ? "+" : ""}${salesDelta}%`,
      ]);
    }
    rows.push(
      ["Ticket promedio", money(averageTicket)],
      ["Pedidos del período", ordersInRange.length],
      ["Pedidos cobrados", paidOrdersInRange.length],
      ["Pedidos pendientes", pendingOrdersInRange.length],
      ["Pedidos completados", completedOrdersInRange.length],
      ["Pedidos cancelados", cancelledOrdersInRange.length],
      ["Por cobrar", money(pendingAmount)],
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
      ["Productos más vendidos", "Unidades", "Ingresos"],
      ...topProducts.map((product) => [product.name, product.quantity, product.revenue]),
      [],
      ["Categoría", "Unidades", "Ingresos", "% del menú"],
      ...categoryBreakdown.rows.map((row) => [
        row.category,
        row.quantity,
        row.revenue,
        categoryBreakdown.itemsRevenue
          ? `${Math.round((row.revenue / categoryBreakdown.itemsRevenue) * 100)}%`
          : "0%",
      ]),
      [],
      ["Canal", "Pedidos", "Ingresos", "% de ingresos"],
      ...serviceBreakdown.map((row) => [
        serviceLabel(row.service),
        row.count,
        row.amount,
        `${row.share}%`,
      ]),
      [],
      ["Día de la semana", "Pedidos", "Ingresos"],
      ...weekdayBreakdown.map((row) => [row.fullLabel, row.count, row.amount]),
      [],
      ["Hora pico", "Cobros", "Ingresos"],
      ...peakHours.map((row) => [formatHourLabel(row.hour), row.count, row.amount]),
      [],
      ["Transacciones del período", "Código", "Cliente", "Servicio", "Fecha", "Método", "Total"],
      ...transactions.map((order) => [
        order.code,
        order.customerName,
        serviceLabel(order.serviceType),
        new Date(order.paidAt ?? order.createdAt).toLocaleString("es-CO"),
        PAYMENT_LABELS[order.paymentMethod],
        order.total,
      ]),
    );
    const suffix =
      rangePreset === "custom"
        ? `${customFrom || "inicio"}_${customTo || "fin"}`
        : rangePreset;
    downloadFile(
      `domitacos-reporte-${branchSlug || "sede"}-${suffix}-${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv(rows),
    );
    notify(`Reporte (${range.label}) descargado en CSV`);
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
      label: "Ventas cobradas",
      value: compactMoney(totalSales),
      detail: `${paidOrdersInRange.length} ${
        paidOrdersInRange.length === 1 ? "cobro" : "cobros"
      } · ${range.label}`,
      icon: <Wallet size={19} />,
      tone: "red",
    },
    {
      label: "Ticket promedio",
      value: compactMoney(averageTicket),
      detail: "Por pedido cobrado en el período",
      icon: <ShoppingBag size={19} />,
      tone: "orange",
    },
    {
      label: "Pedidos del período",
      value: String(ordersInRange.length),
      detail: `${completedOrdersInRange.length} completados · ${pendingOrdersInRange.length} pendientes`,
      icon: <TrendingUp size={19} />,
      tone: "green",
    },
    {
      label: "Por cobrar",
      value: compactMoney(pendingAmount),
      detail: `${unpaidOrdersInRange.length} ${
        unpaidOrdersInRange.length === 1 ? "pedido sin pago" : "pedidos sin pago"
      }`,
      icon: <Clock3 size={19} />,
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
              Estadísticas de <strong>{branchName}</strong> para el rango seleccionado. Los
              pedidos sin cobro no se cuentan como venta. Cambia de sucursal arriba para
              comparar cada sede.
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

        <section className="super-range" aria-label="Filtro de fechas">
          <div className="super-range__presets" role="group" aria-label="Período">
            {RANGE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={rangePreset === preset.id ? "is-active" : ""}
                aria-pressed={rangePreset === preset.id}
                onClick={() => handlePreset(preset.id)}
              >
                {preset.label}
              </button>
            ))}
          </div>
          {rangePreset === "custom" && (
            <div className="super-range__custom">
              <label>
                <span>Desde</span>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(event) => handleCustomFrom(event.target.value)}
                />
              </label>
              <label>
                <span>Hasta</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(event) => handleCustomTo(event.target.value)}
                />
              </label>
            </div>
          )}
          <span className="super-range__summary">
            <CalendarDays size={14} /> {range.label}
          </span>
        </section>

        <section className="super-hero">
          <div className="super-hero__glow" />
          <div className="super-hero__grid" />
          <div className="super-hero__copy">
            <span className="super-hero__eyebrow">
              <span className="live-dot" /> Fuente: {dataSourceLabel(dataMode)} ·{" "}
              {range.label}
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
              Descargar reporte del período
            </button>
          </div>
          <div className="super-hero__impact">
            <div className="super-hero__impact-main">
              <span>Ingresos cobrados</span>
              <strong>{compactMoney(totalSales)}</strong>
              <small>
                {paidOrdersInRange.length}{" "}
                {paidOrdersInRange.length === 1 ? "transacción pagada" : "transacciones pagadas"}{" "}
                · {range.label.toLowerCase()}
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
              {dailyAverage !== null && (
                <span>
                  <TrendingUp size={14} /> {money(dailyAverage)} promedio diario
                </span>
              )}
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
                <h2>Ingresos cobrados</h2>
              </div>
              <span className="super-badge">
                <CalendarDays size={12} /> {granularityLabel}
              </span>
            </div>
            <div className="super-chart-summary">
              <div>
                <strong>{compactMoney(totalSales)}</strong>
                {previousSales === null ? (
                  <span className="trend">
                    <Info size={14} /> Sin período anterior comparable
                  </span>
                ) : previousSales === 0 ? (
                  <span className="trend">
                    <Info size={14} /> Sin ventas en el período anterior
                  </span>
                ) : (
                  <span
                    className={`trend ${
                      (salesDelta ?? 0) >= 0 ? "trend--positive" : "trend--negative"
                    }`}
                  >
                    <ArrowUpRight size={14} /> {(salesDelta ?? 0) >= 0 ? "+" : ""}
                    {salesDelta ?? 0}% vs. período anterior
                  </span>
                )}
              </div>
              <span>
                <i className="legend-dot legend-dot--primary" /> Pagos registrados
                {dailyAverage !== null ? ` · ${money(dailyAverage)} / día` : ""}
              </span>
            </div>
            {totalSales > 0 ? (
              <RevenueChart data={chartSeries} />
            ) : (
              <div className="super-empty">
                <BarChart3 size={22} />
                <strong>Aún no hay pagos en este período</strong>
                <span>
                  Cuando el equipo cobre un pedido dentro del rango, aparecerá aquí con su
                  fecha de pago.
                </span>
              </div>
            )}
            <div className="super-chart-note">
              <Info size={14} />
              <span>
                Suma de <strong>total</strong> por fecha de pago dentro del rango
                seleccionado. No incluye pedidos pendientes de cobro ni pedidos cancelados.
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
                <span className="live-dot" /> {ordersInRange.length} registros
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
                <strong>{ordersInRange.length}</strong>
              </div>
              <div>
                <span><Clock3 size={14} /> Pendientes</span>
                <strong>{pendingOrdersInRange.length}</strong>
              </div>
              <div>
                <span><Check size={14} /> Completados</span>
                <strong>{completedOrdersInRange.length}</strong>
              </div>
              <div>
                <span><Info size={14} /> Cancelados</span>
                <strong>{cancelledOrdersInRange.length}</strong>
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

        <div className="super-grid super-grid--reports">
          <section className="panel super-report-panel">
            <div className="panel__head">
              <div>
                <span className="panel__eyebrow">Productos</span>
                <h2>Más vendidos</h2>
              </div>
              <span className="comparison-legend">Por unidades cobradas</span>
            </div>
            {topProducts.length > 0 ? (
              <div className="report-bars super-report-bars">
                {topProducts.map((product, index) => (
                  <div className="report-bar" key={product.name}>
                    <div>
                      <strong>
                        <b className="super-rank">{index + 1}</b>
                        {product.name}
                      </strong>
                      <span>
                        {product.quantity} uds · {money(product.revenue)}
                      </span>
                    </div>
                    <div className="report-bar__track">
                      <span
                        style={{
                          width: `${(product.quantity / maxProductQuantity) * 100}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="super-empty super-empty--compact">
                <ShoppingBag size={22} />
                <strong>Sin productos vendidos en el período</strong>
                <span>
                  Los platos aparecerán cuando se cobre un pedido dentro del rango.
                </span>
              </div>
            )}
            <div className="super-report-foot">
              <Info size={14} />
              {topProducts.length > 0
                ? `${topProducts.length} productos con más salida · unidades cobradas en el período`
                : "Sin ventas registradas en el período"}
            </div>
          </section>

          <section className="panel super-report-panel">
            <div className="panel__head">
              <div>
                <span className="panel__eyebrow">Menú</span>
                <h2>Ventas por categoría</h2>
              </div>
              <span className="comparison-legend">Participación del menú</span>
            </div>
            {categoryBreakdown.rows.length > 0 ? (
              <div className="report-bars super-report-bars">
                {categoryBreakdown.rows.map((row) => {
                  const share = categoryBreakdown.itemsRevenue
                    ? Math.round((row.revenue / categoryBreakdown.itemsRevenue) * 100)
                    : 0;
                  return (
                    <div className="report-bar" key={row.category}>
                      <div>
                        <strong>{row.category}</strong>
                        <span>
                          {money(row.revenue)} · {share}%
                        </span>
                      </div>
                      <div className="report-bar__track">
                        <span style={{ width: `${share}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="super-empty super-empty--compact">
                <PieChart size={22} />
                <strong>Sin ventas de menú en el período</strong>
                <span>
                  Las categorías se llenan con los platos y bebidas de pedidos cobrados.
                </span>
              </div>
            )}
            <div className="super-report-foot">
              <Info size={14} />
              {categoryBreakdown.itemsRevenue > 0
                ? `${money(categoryBreakdown.itemsRevenue)} en platos y bebidas (sin domicilio ni propina)`
                : "Sin ventas de menú en el período"}
            </div>
          </section>
        </div>

        <div className="super-grid super-grid--reports-3">
          <section className="panel super-report-panel">
            <div className="panel__head">
              <div>
                <span className="panel__eyebrow">Canales</span>
                <h2>Mesa vs. domicilio</h2>
              </div>
            </div>
            {totalSales > 0 ? (
              <>
                <div className="channel-split super-channel">
                  <div
                    className="channel-split__visual"
                    style={{ ["--share" as string]: `${dineInBreakdown.share}%` }}
                  >
                    <span>{dineInBreakdown.share}%</span>
                    <small>en mesa</small>
                  </div>
                  <div className="channel-split__legend">
                    <span>
                      <i className="channel-dot channel-dot--table" />
                      En mesa
                      <strong>
                        {dineInBreakdown.count} · {money(dineInBreakdown.amount)}
                      </strong>
                    </span>
                    <span>
                      <i className="channel-dot channel-dot--delivery" />
                      A domicilio
                      <strong>
                        {deliveryBreakdown.count} · {money(deliveryBreakdown.amount)}
                      </strong>
                    </span>
                  </div>
                </div>
                <div className="super-report-foot">
                  <Info size={14} />
                  {paidOrdersInRange.length} pedidos cobrados · participación por ingresos
                </div>
              </>
            ) : (
              <div className="super-empty super-empty--compact">
                <Store size={22} />
                <strong>Sin pedidos cobrados</strong>
                <span>
                  Cambia el rango de fechas o cobra un pedido para ver los canales.
                </span>
              </div>
            )}
          </section>

          <section className="panel super-report-panel">
            <div className="panel__head">
              <div>
                <span className="panel__eyebrow">Semana</span>
                <h2>Ventas por día</h2>
              </div>
            </div>
            {totalSales > 0 ? (
              <>
                <div className="report-bars super-report-bars">
                  {weekdayBreakdown.map((day) => (
                    <div className="report-bar" key={day.label}>
                      <div>
                        <strong>{day.label}</strong>
                        <span>
                          {day.count} {day.count === 1 ? "pedido" : "pedidos"} ·{" "}
                          {money(day.amount)}
                        </span>
                      </div>
                      <div className="report-bar__track">
                        <span style={{ width: `${(day.amount / maxWeekdayAmount) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="super-report-foot">
                  <Info size={14} />
                  Mejor día: {bestWeekday.fullLabel} · {money(bestWeekday.amount)}
                </div>
              </>
            ) : (
              <div className="super-empty super-empty--compact">
                <CalendarDays size={22} />
                <strong>Sin ventas en el período</strong>
                <span>Los días con más ventas aparecerán al cobrar pedidos.</span>
              </div>
            )}
          </section>

          <section className="panel super-report-panel">
            <div className="panel__head">
              <div>
                <span className="panel__eyebrow">Horarios</span>
                <h2>Horas pico</h2>
              </div>
            </div>
            {peakHours.length > 0 ? (
              <>
                <div className="report-bars super-report-bars">
                  {peakHours.map((row) => (
                    <div className="report-bar" key={row.hour}>
                      <div>
                        <strong>{formatHourLabel(row.hour)}</strong>
                        <span>
                          {row.count} {row.count === 1 ? "cobro" : "cobros"} ·{" "}
                          {money(row.amount)}
                        </span>
                      </div>
                      <div className="report-bar__track">
                        <span style={{ width: `${(row.amount / maxHourAmount) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="super-report-foot">
                  <Info size={14} />
                  Franjas con más ingresos cobrados en el período
                </div>
              </>
            ) : (
              <div className="super-empty super-empty--compact">
                <Clock3 size={22} />
                <strong>Sin cobros en el período</strong>
                <span>Las horas con más ventas aparecerán al cobrar pedidos.</span>
              </div>
            )}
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
                <i className="legend-dot legend-dot--primary" /> Solo pagos del período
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
              Total cobrado: {money(totalSales)} · Por cobrar: {money(pendingAmount)} ·{" "}
              {range.label}
            </div>
          </section>

          <section className="panel changes-panel">
            <div className="panel__head">
              <div>
                <span className="panel__eyebrow">Movimientos</span>
                <h2>Historial de transacciones</h2>
              </div>
              {transactions.length > 0 && (
                <span className="comparison-legend">
                  <i className="legend-dot legend-dot--primary" />{" "}
                  {hasActiveTransactionFilters
                    ? `${filteredTransactions.length} de ${transactions.length}`
                    : transactions.length}{" "}
                  {transactions.length === 1 ? "pago" : "pagos"}
                </span>
              )}
            </div>
            {transactions.length > 0 && (
              <div
                className="super-tx-filters"
                role="search"
                aria-label="Filtrar transacciones"
              >
                <div className="super-tx-filters__search">
                  <Search size={14} aria-hidden="true" />
                  <input
                    type="search"
                    value={txQuery}
                    onChange={(event) => setTxQuery(event.target.value)}
                    placeholder="Buscar código, cliente o teléfono"
                    aria-label="Buscar transacción"
                  />
                  {hasActiveTransactionFilters && (
                    <button
                      type="button"
                      className="super-tx-filters__clear"
                      onClick={clearTransactionFilters}
                    >
                      <X size={13} aria-hidden="true" /> Limpiar
                    </button>
                  )}
                </div>
                <div className="super-tx-filters__grid">
                  <label>
                    <span>Día</span>
                    <input
                      type="date"
                      value={txDate}
                      onChange={(event) => setTxDate(event.target.value)}
                    />
                  </label>
                  <label>
                    <span>Mesero</span>
                    <select
                      value={txWaiter}
                      onChange={(event) => setTxWaiter(event.target.value)}
                      disabled={
                        transactionWaiters.names.length === 0 &&
                        !transactionWaiters.hasUnassigned
                      }
                    >
                      <option value="all">Todos</option>
                      {transactionWaiters.names.map((waiter) => (
                        <option key={waiter} value={waiter}>
                          {waiter}
                        </option>
                      ))}
                      {transactionWaiters.hasUnassigned && (
                        <option value="__unassigned__">Sin asignar</option>
                      )}
                    </select>
                  </label>
                  <label>
                    <span>Canal</span>
                    <select
                      value={txService}
                      onChange={(event) =>
                        setTxService(
                          event.target.value as "all" | "dine_in" | "delivery",
                        )
                      }
                    >
                      <option value="all">Todos</option>
                      <option value="dine_in">En mesa</option>
                      <option value="delivery">A domicilio</option>
                    </select>
                  </label>
                  <label>
                    <span>Pago</span>
                    <select
                      value={txPayment}
                      onChange={(event) =>
                        setTxPayment(event.target.value as PaymentMethod | "all")
                      }
                    >
                      <option value="all">Todos</option>
                      {transactionPaymentMethods.map((method) => (
                        <option key={method} value={method}>
                          {PAYMENT_LABELS[method]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            )}
            {filteredTransactions.length > 0 ? (
              <>
                <div className="super-transactions">
                  {pagedTransactions.map((order) => (
                    <button
                      type="button"
                      className="super-transaction"
                      key={order.id}
                      onClick={() => setSelectedTransaction(order)}
                      aria-label={`Ver detalle de la transacción ${order.code} de ${order.customerName}`}
                    >
                      <span className="super-transaction__icon">
                        {order.serviceType === "dine_in" ? (
                          <UtensilsCrossed size={15} />
                        ) : (
                          <Bike size={15} />
                        )}
                      </span>
                      <span className="super-transaction__copy">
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
                      </span>
                      <strong className="super-transaction__amount">{money(order.total)}</strong>
                      <ChevronRight
                        size={15}
                        className="super-transaction__chevron"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
                {transactionPageCount > 1 && (
                  <nav
                    className="super-pagination"
                    aria-label="Paginación de transacciones"
                  >
                    <button
                      type="button"
                      className="super-pagination__nav"
                      disabled={safeTransactionPage === 1}
                      onClick={() => setTransactionPage(safeTransactionPage - 1)}
                      aria-label="Página anterior"
                    >
                      <ChevronLeft size={14} />
                      Anterior
                    </button>
                    <div className="super-pagination__pages">
                      {buildPageItems(safeTransactionPage, transactionPageCount).map(
                        (item, index) =>
                          item === "gap" ? (
                            <span
                              key={`gap-${index}`}
                              className="super-pagination__gap"
                              aria-hidden="true"
                            >
                              …
                            </span>
                          ) : (
                            <button
                              key={item}
                              type="button"
                              className={`super-pagination__page ${
                                item === safeTransactionPage ? "is-active" : ""
                              }`}
                              aria-label={`Página ${item}`}
                              aria-current={
                                item === safeTransactionPage ? "page" : undefined
                              }
                              onClick={() => setTransactionPage(item)}
                            >
                              {item}
                            </button>
                          ),
                      )}
                    </div>
                    <button
                      type="button"
                      className="super-pagination__nav"
                      disabled={safeTransactionPage === transactionPageCount}
                      onClick={() => setTransactionPage(safeTransactionPage + 1)}
                      aria-label="Página siguiente"
                    >
                      Siguiente
                      <ChevronRight size={14} />
                    </button>
                  </nav>
                )}
              </>
            ) : transactions.length > 0 ? (
              <div className="super-empty super-empty--compact">
                <Filter size={22} />
                <strong>Sin movimientos con estos filtros</strong>
                <span>Ajusta o limpia los filtros para ver los pagos del rango.</span>
                <button
                  type="button"
                  className="btn btn--outline"
                  onClick={clearTransactionFilters}
                >
                  Limpiar filtros
                </button>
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
                    {filteredTransactions.length
                      ? `Mostrando ${firstTransactionShown}–${lastTransactionShown} de ${filteredTransactions.length} ${
                          filteredTransactions.length === 1 ? "pago" : "pagos"
                        }${
                          hasActiveTransactionFilters
                            ? ` (de ${transactions.length} del rango)`
                            : ""
                        }`
                      : transactions.length
                        ? "Sin pagos con estos filtros"
                        : "Sin pagos para mostrar"}
                  </strong>
                  <small>
                    Toca un movimiento para ver su detalle. Del más reciente al más antiguo.
                    {transactionPageCount > 1
                      ? ` Página ${safeTransactionPage} de ${transactionPageCount}.`
                      : ""}
                  </small>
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
              <small>Pedidos del período</small>
              <strong>{ordersInRange.length}</strong>
              <span>{range.label}</span>
            </div>
            <div>
              <small>Pedidos pendientes</small>
              <strong>{pendingOrdersInRange.length}</strong>
              <span>Sin entregar en el período</span>
            </div>
            <div>
              <small>Pedidos completados</small>
              <strong>{completedOrdersInRange.length}</strong>
              <span>Entregados o servidos en el período</span>
            </div>
            <div>
              <small>Pedidos cancelados</small>
              <strong>{cancelledOrdersInRange.length}</strong>
              <span>Registrados en el período</span>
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
        </section>

        <footer className="super-footer">
          <span>DomiTacos · Panel de superadministración</span>
          <span>
            <span className="live-dot" /> Actualizado {formatClock(updatedAt)} · Fuente:{" "}
            {dataSourceLabel(dataMode)}
          </span>
        </footer>
      </main>

      <TransactionDetailModal
        order={selectedTransaction}
        branchName={branchName}
        onClose={() => setSelectedTransaction(null)}
      />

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

function TransactionDetailModal({
  order,
  branchName,
  onClose,
}: {
  order: Order | null;
  branchName: string;
  onClose: () => void;
}) {
  const paidDate = order ? new Date(order.paidAt ?? order.createdAt) : null;
  const createdDate = order ? new Date(order.createdAt) : null;
  const isDineIn = order?.serviceType === "dine_in";
  const itemsCount = order
    ? order.items.reduce((sum, item) => sum + item.quantity, 0)
    : 0;
  const longDate = (date: Date) =>
    date.toLocaleString("es-CO", {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

  return (
    <Modal
      open={Boolean(order)}
      onClose={onClose}
      position="right"
      className="super-tx-drawer"
      label="Cerrar detalle de la transacción"
    >
      {order && paidDate && createdDate ? (
        <>
          <div className="super-tx-head">
            <div>
              <span className="eyebrow eyebrow--small">Detalle de la transacción</span>
              <h2>{order.code}</h2>
              <span>{longDate(paidDate)}</span>
            </div>
            <button
              type="button"
              className="icon-button"
              onClick={onClose}
              aria-label="Cerrar"
            >
              <X size={19} />
            </button>
          </div>

          <div className="super-tx-hero">
            <div>
              <small>Total cobrado</small>
              <strong>{money(order.total)}</strong>
            </div>
            <div className="super-tx-tags">
              <span className="super-tx-tag super-tx-tag--paid">
                <Check size={12} /> Pagado
              </span>
              <span className="super-tx-tag">
                <CreditCard size={12} /> {PAYMENT_LABELS[order.paymentMethod]}
              </span>
              <span className="super-tx-tag">
                {isDineIn ? <UtensilsCrossed size={12} /> : <Bike size={12} />}{" "}
                {serviceLabel(order.serviceType)}
              </span>
            </div>
          </div>

          <div className="super-tx-meta">
            <div>
              <span className="super-tx-meta__icon">
                <ReceiptText size={15} />
              </span>
              <span>
                <small>Cliente</small>
                <strong>{order.customerName}</strong>
              </span>
            </div>
            {order.phone ? (
              <div>
                <span className="super-tx-meta__icon">
                  <Phone size={15} />
                </span>
                <span>
                  <small>Teléfono</small>
                  <strong>{order.phone}</strong>
                </span>
              </div>
            ) : null}
            <div>
              <span className="super-tx-meta__icon">
                <Store size={15} />
              </span>
              <span>
                <small>Sucursal</small>
                <strong>{branchName}</strong>
              </span>
            </div>
            <div>
              <span className="super-tx-meta__icon">
                {isDineIn ? <UtensilsCrossed size={15} /> : <Bike size={15} />}
              </span>
              <span>
                <small>{isDineIn ? "Mesa" : "Domiciliario"}</small>
                <strong>
                  {isDineIn
                    ? order.tableNumber
                      ? `Mesa ${order.tableNumber}${
                          order.tableZone ? ` · ${order.tableZone}` : ""
                        }`
                      : "En mesa"
                    : order.courier || "Sin asignar"}
                </strong>
              </span>
            </div>
            {isDineIn && order.waiter ? (
              <div>
                <span className="super-tx-meta__icon">
                  <Users size={15} />
                </span>
                <span>
                  <small>Mesero</small>
                  <strong>{order.waiter}</strong>
                </span>
              </div>
            ) : null}
            {!isDineIn && order.address ? (
              <div className="super-tx-meta__wide">
                <span className="super-tx-meta__icon">
                  <MapPin size={15} />
                </span>
                <span>
                  <small>Dirección de entrega</small>
                  <strong>{order.address}</strong>
                  {order.addressNotes ? <em>{order.addressNotes}</em> : null}
                </span>
              </div>
            ) : null}
            {order.paymentNotes ? (
              <div className="super-tx-meta__wide">
                <span className="super-tx-meta__icon">
                  <Info size={15} />
                </span>
                <span>
                  <small>Nota de pago</small>
                  <strong>{order.paymentNotes}</strong>
                </span>
              </div>
            ) : null}
          </div>

          <div className="super-tx-section">
            <span className="super-tx-label">
              Productos · {itemsCount} {itemsCount === 1 ? "ítem" : "ítems"}
            </span>
            <div className="super-tx-items">
              {order.items.map((item, index) => (
                <div
                  className="super-tx-item"
                  key={`${item.productId}-${item.notes}-${index}`}
                >
                  {item.image ? (
                    <img src={item.image} alt="" />
                  ) : (
                    <span className="super-tx-item__placeholder">
                      <UtensilsCrossed size={14} />
                    </span>
                  )}
                  <div>
                    <strong>
                      <span>{item.quantity}×</span> {item.name}
                    </strong>
                    <small>
                      {money(item.price)} c/u
                      {item.notes ? ` · ${item.notes}` : ""}
                    </small>
                  </div>
                  <span>{money(item.price * item.quantity)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="super-tx-totals">
            <div>
              <span>Subtotal</span>
              <span>{money(order.subtotal)}</span>
            </div>
            <div>
              <span>{isDineIn ? "Servicio en mesa" : "Domicilio"}</span>
              <span>{isDineIn ? "Incluido" : money(order.deliveryFee)}</span>
            </div>
            {order.tip ? (
              <div>
                <span>Propina</span>
                <span>{money(order.tip)}</span>
              </div>
            ) : null}
            <div>
              <span>Total</span>
              <strong>{money(order.total)}</strong>
            </div>
          </div>

          <div className="super-tx-dates">
            <span>
              <strong>Creado:</strong> {longDate(createdDate)}
            </span>
            <span>
              <strong>Cobrado:</strong> {longDate(paidDate)}
            </span>
          </div>

          <div className="super-tx-actions">
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              Cerrar
            </button>
          </div>
        </>
      ) : null}
    </Modal>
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
  data: Array<{ label: string; fullLabel?: string; value: number }>;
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
  const tooltipWidth = 180;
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
              aria-label={`${point.fullLabel ?? point.label}: ${money(point.value)}`}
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
              {data[activeIndex].fullLabel ?? data[activeIndex].label}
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
