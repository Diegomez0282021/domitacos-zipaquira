import type { Order, OrderStatus, PaymentMethod, Role, ServiceType } from "./types";

export interface ScheduleEntry {
  days: string;
  hours: string;
}

/** Lee el horario guardado (una o varias franjas) sin romper datos antiguos. */
export function parseSchedule(value: string): ScheduleEntry[] {
  const text = value?.trim();
  if (!text) return [{ days: "Lunes a domingo", hours: "" }];
  const rows = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [days, hours] = line.split("||").map((part) => part.trim());
      if (hours) return { days: days || "Lunes a domingo", hours };
      return { days: "Lunes a domingo", hours: days };
    });
  return rows.length ? rows : [{ days: "Lunes a domingo", hours: text }];
}

/** Una sola línea para lugares compactos (sidebar, PDF). */
export function formatSchedule(value: string): string {
  return parseSchedule(value)
    .map((row) => (row.days ? `${row.days}: ${row.hours}` : row.hours))
    .join(" · ");
}

export const money = (value: number) =>
  `$${Math.round(value).toLocaleString("es-CO")}`;

export const compactMoney = (value: number) => {
  if (value >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(1).replace(".", ",")}M`;
  }
  if (value >= 1000) {
    return `$${Math.round(value / 1000)}k`;
  }
  return money(value);
};

export const formatClock = (timestamp: number) =>
  new Intl.DateTimeFormat("es-CO", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(timestamp)
    .replace("a. m.", "a.m.")
    .replace("p. m.", "p.m.");

export const minutesAgo = (timestamp: number) =>
  Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));

export const timeAgo = (timestamp: number) => {
  const mins = minutesAgo(timestamp);
  if (mins < 1) return "ahora";
  if (mins < 60) return `hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  return `hace ${hours} h`;
};

export const clockFromMinutes = (timestamp: number) =>
  formatClock(timestamp + 38 * 60_000);

export const ROLE_LABELS: Record<Role, string> = {
  client: "Cliente",
  admin: "Administrador",
  kitchen: "Taquero",
  mesero: "Mesero",
  delivery: "Domiciliario",
  superadmin: "Superadministrador",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  client: "Domicilios y seguimiento",
  admin: "Ventas, menú y operación",
  kitchen: "Cocina y preparación",
  mesero: "Toma comandas y sirve mesas",
  delivery: "Entregas y rutas",
  superadmin: "Resultados del negocio",
};

export const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Recibido",
  preparing: "En cocina",
  ready: "Listo",
  picked_up: "Recogido",
  on_the_way: "En camino",
  delivered: "Entregado",
};

export const KITCHEN_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Pendiente",
  preparing: "Pendiente",
  ready: "Listo",
  picked_up: "Recogido",
  on_the_way: "En camino",
  delivered: "Servido",
};

export const CLIENT_STEPS = [
  { key: "pending", title: "Pedido recibido", detail: "Confirmamos tu orden y la enviamos a cocina." },
  { key: "preparing", title: "En la cocina", detail: "Estamos preparando todo recién hecho para ti." },
  { key: "ready", title: "Pedido listo", detail: "Tu pedido está empacado y esperando al domiciliario." },
  { key: "on_the_way", title: "En camino", detail: "Tu domiciliario ya recogió el pedido y va hacia ti." },
  { key: "delivered", title: "Entregado", detail: "¡Buen provecho! Tu pedido llegó a su destino." },
] as const;

export const CLIENT_DINE_IN_STEPS = [
  { key: "pending", title: "Pedido recibido", detail: "La cocina ya tiene tu comanda en la mano." },
  { key: "preparing", title: "En la cocina", detail: "Tus tacos se están haciendo al momento." },
  { key: "ready", title: "Listo para servir", detail: "Está emplatado y tu mesero lo lleva a la mesa." },
  { key: "on_the_way", title: "En tu mesa", detail: "Tu mesero está sirviendo la comanda." },
  { key: "delivered", title: "¡Buen provecho!", detail: "Pedido servido. Disfruta la fiesta." },
] as const;

export const SERVICE_LABELS: Record<ServiceType, string> = {
  delivery: "Domicilio",
  dine_in: "En mesa",
};

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: "Efectivo",
  nequi: "Nequi",
  daviplata: "Daviplata",
  bancolombia: "Bancolombia",
  llaves: "Llaves",
  card: "Tarjeta",
};

export const PAYMENT_METHODS: PaymentMethod[] = [
  "cash",
  "nequi",
  "daviplata",
  "bancolombia",
  "llaves",
];

export interface TablePaymentSummary {
  total: number;
  dueTotal: number;
  paidTotal: number;
  allPaid: boolean;
  partiallyPaid: boolean;
  lastPaidAt?: number;
  paidMethod?: PaymentMethod;
}

export function tablePaymentSummary(orders: Order[]): TablePaymentSummary {
  const paidOrders = orders.filter((order) => Boolean(order.paidAt));
  const dueOrders = orders.filter((order) => !order.paidAt);
  const paidTotal = paidOrders.reduce((sum, order) => sum + order.total, 0);
  const dueTotal = dueOrders.reduce((sum, order) => sum + order.total, 0);
  const lastPaid = [...paidOrders].sort(
    (a, b) => (b.paidAt ?? 0) - (a.paidAt ?? 0),
  )[0];
  return {
    total: paidTotal + dueTotal,
    dueTotal,
    paidTotal,
    allPaid: orders.length > 0 && dueOrders.length === 0,
    partiallyPaid: paidOrders.length > 0 && dueOrders.length > 0,
    lastPaidAt: lastPaid?.paidAt,
    paidMethod: lastPaid?.paymentMethod,
  };
}

export const orderIsDineIn = (order: Pick<Order, "serviceType">) =>
  order.serviceType === "dine_in";

export const orderLocation = (order: Order) =>
  order.serviceType === "dine_in"
    ? `Mesa ${order.tableNumber ?? 1} · ${order.tableZone ?? "Salón"}`
    : order.address;

export const orderEta = (order: Order) =>
  order.serviceType === "dine_in" ? "15–25 min" : `${order.etaMinutes} min`;

export const statusLabelFor = (order: Order, status: OrderStatus = order.status) => {
  if (order.serviceType === "dine_in") {
    if (status === "delivered") return "Servido";
    if (status === "ready") return "Listo para servir";
    if (status === "picked_up" || status === "on_the_way") return "En tu mesa";
  }
  return STATUS_LABELS[status];
};

export function downloadFile(filename: string, content: string, mime = "text/csv;charset=utf-8") {
  const blob = new Blob(["\ufeff", content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function toCsv(rows: Array<Array<string | number>>) {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const value = String(cell ?? "").replace(/"/g, '""');
          return `"${value}"`;
        })
        .join(","),
    )
    .join("\r\n");
}

export const statusTone: Record<OrderStatus, string> = {
  pending: "amber",
  preparing: "orange",
  ready: "green",
  picked_up: "blue",
  on_the_way: "blue",
  delivered: "neutral",
};

export const statusProgress = (status: OrderStatus) => {
  switch (status) {
    case "pending":
      return 0;
    case "preparing":
      return 1;
    case "ready":
      return 2;
    case "picked_up":
    case "on_the_way":
      return 3;
    case "delivered":
      return 4;
    default:
      return 0;
  }
};

export const cartCount = (cart: { quantity: number }[]) =>
  cart.reduce((sum, line) => sum + line.quantity, 0);

export const orderItemsCount = (order: { items: { quantity: number }[] }) =>
  order.items.reduce((sum, line) => sum + line.quantity, 0);

export const initials = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
