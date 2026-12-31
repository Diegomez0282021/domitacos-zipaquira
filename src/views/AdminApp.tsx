import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  BarChart3,
  Bell,
  Bike,
  Check,
  ChefHat,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  Clock3,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Flame,
  ImagePlus,
  Info,
  LayoutDashboard,
  Leaf,
  MapPin,
  Megaphone,
  MessageCircle,
  MoreHorizontal,
  Package,
  PackageCheck,
  Pencil,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
  Star,
  Store,
  Timer,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
} from "lucide-react";
import { useApp } from "../store";
import { Avatar, Brand, Modal, RoleSwitcher, StatusBadge, useToast } from "../components/UI";
import { FormError } from "../components/FormError";
import {
  buildCustomerOrderWhatsAppLink,
  customerWhatsAppNumber,
} from "../lib/whatsapp";
import type {
  AdminView,
  Branch,
  BranchNews,
  Category,
  Order,
  OrderStatus,
  PaymentMethod,
  Product,
  ProductImage,
  Review,
  StaffAccountProfile,
  StaffMember,
  StaffStatus,
} from "../types";
import {
  compactMoney,
  downloadFile,
  formatClock,
  formatSchedule,
  initials,
  money,
  orderEta,
  orderItemsCount,
  parseSchedule,
  orderLocation,
  PAYMENT_LABELS,
  PAYMENT_METHODS,
  statusLabelFor,
  statusProgress,
  tablePaymentSummary,
  toCsv,
  timeAgo,
} from "../lib";
import {
  isAutomatedWhatsappConfirmation,
  isWhatsappConfirmationVerified,
} from "../lib/whatsappConfirmation";
import {
  canonicalizeCopPriceInput,
  DEFAULT_NEW_PRODUCT_PRICE,
  isValidCopProductPrice,
  MAX_COP_PRODUCT_PRICE,
  parseCopPriceInput,
  sanitizeCopPriceInput,
} from "../lib/productPrice";
import {
  newProductImageId,
  PRODUCT_IMAGE_ACCEPT,
  PRODUCT_IMAGE_MAX_GALLERY,
  productGallery,
  productImageStoragePath,
} from "../lib/productImage";
import { appRoleForStaffRole, staffShiftLabel } from "../lib/staffManagement";
import { isSharedProduct } from "../lib/sharedMenu";
import { validateScheduleEntry } from "../lib/deliverySchedule";
import {
  getAdminOrderNotificationSummary,
  getAdminUnreadOrderCount,
  needsWhatsappConfirmationBeforeKitchen,
} from "../lib/orderActions";
import { seedBranches, TABLES } from "../data";

const navItems: Array<{
  id: AdminView;
  label: string;
  short: string;
  icon: ReactNode;
}> = [
  { id: "overview", label: "Resumen", short: "Resumen", icon: <LayoutDashboard size={18} /> },
  { id: "orders", label: "Pedidos", short: "Pedidos", icon: <ClipboardList size={18} /> },
  { id: "tables", label: "Mesas y cobros", short: "Cobros", icon: <Wallet size={18} /> },
  { id: "products", label: "Menú y productos", short: "Menú", icon: <UtensilsCrossed size={18} /> },
  { id: "news", label: "Novedades", short: "Novedades", icon: <Megaphone size={18} /> },
  { id: "reviews", label: "Reseñas", short: "Reseñas", icon: <Star size={18} /> },
  { id: "team", label: "Equipo", short: "Equipo", icon: <Users size={18} /> },
  { id: "reports", label: "Reportes", short: "Reportes", icon: <BarChart3 size={18} /> },
];

const categories: Category[] = ["Tacos", "Para compartir"];
const MAX_SAVED_READ_NOTIFICATIONS = 2_000;

function loadReadNotificationIds(storageKey: string): Set<string> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(saved)
      ? new Set(saved.filter((id): id is string => typeof id === "string"))
      : new Set();
  } catch {
    return new Set();
  }
}

function saveReadNotificationIds(storageKey: string, ids: Set<string>): void {
  try {
    window.localStorage.setItem(
      storageKey,
      JSON.stringify([...ids].slice(-MAX_SAVED_READ_NOTIFICATIONS)),
    );
  } catch {
    // Notification read state is a convenience; the panel still works in memory.
  }
}

type AdminStatusKey = "preparing" | "ready" | "on_the_way" | "delivered";

const adminStatusOrder: AdminStatusKey[] = [
  "preparing",
  "ready",
  "on_the_way",
  "delivered",
];

/**
 * El admin no cambia estados a mano: los movimientos de cocina, mesero y
 * domiciliario son los que actualizan el pedido. Aquí se agrupan para mostrar
 * solo cuatro estados operativos.
 */
function adminStatusKey(order: Order): AdminStatusKey {
  if (order.status === "delivered") return "delivered";
  if (order.status === "ready") return "ready";
  if (order.status === "picked_up" || order.status === "on_the_way") {
    return "on_the_way";
  }
  return "preparing";
}

function adminStatusLabel(order: Order): string {
  if (
    order.status !== "delivered" &&
    needsWhatsappConfirmationBeforeKitchen(order)
  ) {
    return "Pendiente de confirmación";
  }

  const key = adminStatusKey(order);
  if (key === "delivered") {
    return order.serviceType === "dine_in" ? "Servido" : "Entregado";
  }
  if (key === "ready") return "Preparado";
  if (key === "on_the_way") return "En camino";
  return "En preparación";
}

function adminStatusStep(order: Order): number {
  return { preparing: 0, ready: 1, on_the_way: 2, delivered: 3 }[
    adminStatusKey(order)
  ];
}

function startOfDay(date = new Date()): number {
  const value = new Date(date);
  value.setHours(0, 0, 0, 0);
  return value.getTime();
}

function startOfWeek(date = new Date()): number {
  const value = new Date(date);
  const offset = (value.getDay() + 6) % 7;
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

function sumOrderTotals(orders: Order[]): number {
  return orders.reduce((sum, order) => sum + order.total, 0);
}

type ChartPeriod = "today" | "week" | "month";

interface ChartData {
  primary: number[];
  secondary: number[];
  labels: string[];
  total: number;
  previousTotal: number;
  growth: number | null;
}

const HOUR_LABELS = Array.from({ length: 12 }, (_, index) => {
  const hour = 10 + index;
  const suffix = hour >= 12 ? "pm" : "am";
  return `${hour > 12 ? hour - 12 : hour}${suffix}`;
});

const WEEK_LABELS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

function startOfLocalDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function localDayIndex(from: number, timestamp: number) {
  return Math.round(
    (startOfLocalDay(new Date(timestamp)) - startOfLocalDay(new Date(from))) / 86_400_000,
  );
}

function formatGrowth(growth: number | null) {
  if (growth === null) return "Sin datos previos";
  const value = Math.abs(growth).toLocaleString("es-CO", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `${growth >= 0 ? "+" : "−"}${value}%`;
}

function buildPeriodChart(orders: Order[], period: ChartPeriod, now = Date.now()): ChartData {
  const paid = orders.filter(
    (order): order is Order & { paidAt: number } => typeof order.paidAt === "number",
  );
  const nowDate = new Date(now);
  let primary: number[];
  let secondary: number[];
  let labels: string[];

  if (period === "today") {
    labels = HOUR_LABELS;
    primary = Array(12).fill(0);
    secondary = Array(12).fill(0);
    const todayStart = startOfLocalDay(nowDate);
    const yesterdayStart = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate() - 1,
    ).getTime();
    const currentBucket = Math.min(11, Math.max(0, nowDate.getHours() - 10));
    const toBucket = (timestamp: number) =>
      Math.min(11, Math.max(0, new Date(timestamp).getHours() - 10));
    paid.forEach((order) => {
      const paidAt = order.paidAt;
      if (paidAt >= todayStart && paidAt <= now) {
        primary[toBucket(paidAt)] += order.total;
      } else if (paidAt >= yesterdayStart && paidAt < yesterdayStart + 86_400_000) {
        const bucket = toBucket(paidAt);
        if (bucket <= currentBucket) secondary[bucket] += order.total;
      }
    });
  } else if (period === "week") {
    labels = WEEK_LABELS;
    primary = Array(7).fill(0);
    secondary = Array(7).fill(0);
    const weekdayIndex = (nowDate.getDay() + 6) % 7;
    const weekStart = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate() - weekdayIndex,
    ).getTime();
    const previousWeekStart = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate() - weekdayIndex - 7,
    ).getTime();
    paid.forEach((order) => {
      const paidAt = order.paidAt;
      if (paidAt >= weekStart && paidAt < weekStart + 7 * 86_400_000) {
        const index = localDayIndex(weekStart, paidAt);
        if (index >= 0 && index < 7) primary[index] += order.total;
      } else if (paidAt >= previousWeekStart && paidAt < previousWeekStart + 7 * 86_400_000) {
        const index = localDayIndex(previousWeekStart, paidAt);
        if (index >= 0 && index < 7) secondary[index] += order.total;
      }
    });
  } else {
    const year = nowDate.getFullYear();
    const month = nowDate.getMonth();
    const monthStart = new Date(year, month, 1).getTime();
    const nextMonthStart = new Date(year, month + 1, 1).getTime();
    const previousMonthStart = new Date(year, month - 1, 1).getTime();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const bucketCount = Math.ceil(daysInMonth / 3);
    labels = Array.from({ length: bucketCount }, (_, index) => String(index * 3 + 1));
    primary = Array(bucketCount).fill(0);
    secondary = Array(bucketCount).fill(0);
    paid.forEach((order) => {
      const paidAt = order.paidAt;
      if (paidAt >= monthStart && paidAt < nextMonthStart) {
        const day = new Date(paidAt).getDate();
        const index = Math.min(bucketCount - 1, Math.floor((day - 1) / 3));
        primary[index] += order.total;
      } else if (paidAt >= previousMonthStart && paidAt < monthStart) {
        const day = new Date(paidAt).getDate();
        const index = Math.min(bucketCount - 1, Math.floor((day - 1) / 3));
        secondary[index] += order.total;
      }
    });
  }

  const total = primary.reduce((sum, value) => sum + value, 0);
  const previousTotal = secondary.reduce((sum, value) => sum + value, 0);
  const growth = previousTotal > 0 ? ((total - previousTotal) / previousTotal) * 100 : null;
  return { primary, secondary, labels, total, previousTotal, growth };
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Buenos días";
  if (hour < 19) return "Buenas tardes";
  return "Buenas noches";
}

function todayLabel() {
  const label = new Intl.DateTimeFormat("es-CO", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export default function AdminApp() {
  const {
    state,
    storeInfo,
    activeBranch,
    updateStoreInfo,
    switchBranch,
    updateBranch,
    createBranch,
    addBranchNews,
    updateBranchNews,
    deleteBranchNews,
    staffSession,
    productById,
    toggleProductAvailability,
    deleteProduct,
    saveProduct,
    addStaffMember,
    updateStaffMember,
    removeStaffMember,
    toggleStaffStatus,
    payTable,
    payOrder,
    confirmOrderWhatsApp,
    reopenTable,
    deleteReview,
  } = useApp();
  const { notify } = useToast();
  const [view, setView] = useState<AdminView>("overview");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const notificationReadStorageKey =
    `domitacos-admin-read-orders-v1:${staffSession?.id ?? state.role}`;
  const [readNotificationIds, setReadNotificationIds] = useState<Set<string>>(
    () => loadReadNotificationIds(notificationReadStorageKey),
  );

  const goHome = () => {
    setView("overview");
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null);
  const selectedOrder = useMemo(
    () => state.orders.find((order) => order.id === selectedOrderId) ?? null,
    [state.orders, selectedOrderId],
  );
  const trackingOrder = useMemo(
    () => state.orders.find((order) => order.id === trackingOrderId) ?? null,
    [state.orders, trackingOrderId],
  );
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [deletingReview, setDeletingReview] = useState<Review | null>(null);
  const [storeOpen, setStoreOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [newBranchOpen, setNewBranchOpen] = useState(false);
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [newsModalOpen, setNewsModalOpen] = useState(false);
  const [editingNews, setEditingNews] = useState<BranchNews | null>(null);
  const [deletingNews, setDeletingNews] = useState<BranchNews | null>(null);
  const [editingTeamMember, setEditingTeamMember] =
    useState<StaffMember | null>(null);
  const [removingTeamMember, setRemovingTeamMember] =
    useState<StaffMember | null>(null);
  const [removingTeamMemberBusy, setRemovingTeamMemberBusy] = useState(false);
  const otherBranches = useMemo(
    () =>
      (state.branches.length ? state.branches : seedBranches)
        .filter((branch) => branch.id !== state.activeBranchId)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [state.branches, state.activeBranchId],
  );

  const activeOrders = state.orders.filter((order) => order.status !== "delivered");
  const orderNotifications = useMemo(
    () => getAdminOrderNotificationSummary(state.orders),
    [state.orders],
  );
  const unreadNotificationCount = getAdminUnreadOrderCount(
    state.orders,
    readNotificationIds,
  );
  const completedOrders = state.orders.filter((order) => order.status === "delivered");
  const paidOrders = state.orders.filter((order) => Boolean(order.paidAt));
  const sales = sumOrderTotals(paidOrders);
  const pendingTotal = sumOrderTotals(
    state.orders.filter((order) => !order.paidAt),
  );
  const salesToday = sumOrderTotals(
    paidOrders.filter((order) => (order.paidAt ?? 0) >= startOfDay()),
  );
  const salesWeek = sumOrderTotals(
    paidOrders.filter((order) => (order.paidAt ?? 0) >= startOfWeek()),
  );
  const salesMonth = sumOrderTotals(
    paidOrders.filter((order) => (order.paidAt ?? 0) >= startOfMonth()),
  );
  const paidTodayCount = paidOrders.filter(
    (order) => (order.paidAt ?? 0) >= startOfDay(),
  ).length;
  const avgTicket = paidOrders.length ? Math.round(sales / paidOrders.length) : 0;
  const deliveredWithTime = completedOrders.filter(
    (order) =>
      order.updatedAt > order.createdAt && order.createdAt >= startOfDay(),
  );
  const averageMinutes = deliveredWithTime.length
    ? Math.round(
        deliveredWithTime.reduce(
          (sum, order) => sum + (order.updatedAt - order.createdAt) / 60_000,
          0,
        ) / deliveredWithTime.length,
      )
    : 0;
  const dineInCount = paidOrders.filter((order) => order.serviceType === "dine_in").length;
  const deliveryCount = paidOrders.length - dineInCount;
  const kitchenLoad = Math.min(
    100,
    Math.round(
      (state.orders.filter(
        (order) => order.status === "pending" || order.status === "ready",
      ).length /
        20) *
        100,
    ),
  );
  const adminStaff =
    state.staff.find((member) => member.profileId === staffSession?.id) ??
    state.staff.find((member) => member.role === "Administradora");
  const adminName =
    adminStaff?.name ?? staffSession?.fullName ?? "Administración DomiTacos";

  const markNotificationRead = (orderId: string) => {
    const next = new Set(readNotificationIds);
    next.add(orderId);
    setReadNotificationIds(next);
    saveReadNotificationIds(notificationReadStorageKey, next);
  };
  const markAllNotificationsRead = () => {
    const next = new Set(readNotificationIds);
    state.orders
      .filter((order) => order.status !== "delivered")
      .forEach((order) => next.add(order.id));
    setReadNotificationIds(next);
    saveReadNotificationIds(notificationReadStorageKey, next);
  };

  useEffect(() => {
    if (!notificationsOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!notificationsRef.current?.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNotificationsOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [notificationsOpen]);

  const openEditor = (product?: Product) => {
    setEditingProduct(product ?? null);
    setEditorOpen(true);
  };

  const handleDelete = () => {
    if (!deletingProduct) return;
    void deleteProduct(deletingProduct.id);
    notify(`${deletingProduct.name} eliminado del menú`, "info");
    setDeletingProduct(null);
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

  const handleDeleteReview = () => {
    if (!deletingReview) return;
    void deleteReview(deletingReview.id);
    notify("Reseña eliminada", "info");
    setDeletingReview(null);
  };

  const saveNewsItem = async (
    news: Omit<BranchNews, "id" | "publishedAt"> & { id?: string },
    options: { branchIds?: string[] } = {},
  ) => {
    const { imageUrl: rawImageUrl, ...rest } = news;
    const payload = {
      ...rest,
      badge: news.badge?.trim() || undefined,
      ctaLabel: news.ctaLabel?.trim() || undefined,
      ...(rawImageUrl !== undefined
        ? { imageUrl: rawImageUrl.trim() }
        : {}),
    };
    if (editingNews) {
      await updateBranchNews({
        ...editingNews,
        ...payload,
      });
      notify("Novedad actualizada");
    } else {
      const targetBranchIds = options.branchIds?.length
        ? options.branchIds
        : undefined;
      await addBranchNews(payload, targetBranchIds);
      const totalBranches = targetBranchIds?.length ?? 1;
      notify(
        totalBranches > 2
          ? `Novedad publicada en ${totalBranches} sedes`
          : totalBranches === 2
            ? "Novedad publicada en ambas sedes"
            : "Novedad publicada en la sucursal",
      );
    }
    setNewsModalOpen(false);
    setEditingNews(null);
  };

  const confirmDeleteNews = async () => {
    if (!deletingNews) return;
    try {
      await deleteBranchNews(deletingNews.id);
      notify("Novedad eliminada", "info");
      setDeletingNews(null);
    } catch (error) {
      notify(
        error instanceof Error ? error.message : "No se pudo eliminar la novedad.",
        "error",
      );
    }
  };

  const saveTeamMember = async (member: StaffMember) => {
    if (editingTeamMember) {
      await updateStaffMember(member);
      notify(`Turno de ${member.name} actualizado`);
    } else {
      await addStaffMember(member);
      notify(`${member.name} agregado al equipo`);
    }
    setTeamModalOpen(false);
    setEditingTeamMember(null);
  };

  const confirmRemoveTeamMember = async () => {
    if (!removingTeamMember || removingTeamMemberBusy) return;
    setRemovingTeamMemberBusy(true);
    try {
      await removeStaffMember(removingTeamMember.id);
      notify(`${removingTeamMember.name} fue retirado del equipo`);
      setRemovingTeamMember(null);
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "No se pudo retirar a la persona del equipo.",
        "error",
      );
    } finally {
      setRemovingTeamMemberBusy(false);
    }
  };

  const handlePayTable = async (tableNumber: number, method: PaymentMethod) => {
    const amount = await payTable(tableNumber, method);
    if (amount > 0) {
      notify(
        `Mesa ${tableNumber} cobrada: ${money(amount)} · ${PAYMENT_LABELS[method]}`,
      );
    } else {
      notify("Esta mesa ya está pagada", "info");
    }
  };

  const handleReopenTable = async (tableNumber: number) => {
    if (await reopenTable(tableNumber)) {
      notify(`Cuenta de la mesa ${tableNumber} reabierta`, "info");
    }
  };

  const handlePayOrder = async (order: Order, method: PaymentMethod) => {
    const amount = await payOrder(order.id, method);
    if (amount > 0) {
      notify(`Pedido ${order.code} cobrado: ${money(amount)} · ${PAYMENT_LABELS[method]}`);
    } else {
      notify("Este pedido ya está pagado", "info");
    }
  };

  const exportOrders = () => {
    const rows: Array<Array<string | number>> = [
      [
        "Código",
        "Fecha",
        "Servicio",
        "Mesa",
        "Zona",
        "Cliente",
        "Teléfono",
        "Dirección",
        "Mesero",
        "Domiciliario",
        "Estado",
        "Ítems",
        "Subtotal",
        "Domicilio",
        "Total",
        "Pago",
      ],
      ...state.orders.map((order) => [
        order.code,
        new Date(order.createdAt).toLocaleString("es-CO"),
        order.serviceType === "dine_in" ? "En mesa" : "Domicilio",
        order.tableNumber ?? "",
        order.tableZone ?? "",
        order.customerName,
        order.phone,
        orderLocation(order),
        order.waiter ?? "",
        order.courier ?? "",
        adminStatusLabel(order),
        orderItemsCount(order),
        order.subtotal,
        order.deliveryFee,
        order.total,
        PAYMENT_LABELS[order.paymentMethod],
      ]),
    ];
    try {
      downloadFile(
        `domitacos-pedidos-${state.activeBranchId || "sede"}-${new Date().toISOString().slice(0, 10)}.csv`,
        toCsv(rows),
      );
      notify(
        `Reporte de pedidos de ${activeBranch?.name ?? storeInfo.name} descargado en CSV`,
      );
    } catch {
      notify("No se pudo generar el reporte. Inténtalo de nuevo.", "error");
    }
  };

  const headers: Record<AdminView, { eyebrow: string; title: string; subtitle: string }> = {
    overview: {
      eyebrow: `${todayLabel()} · ${storeInfo.city.split(",")[0].trim() || "Zipaquirá"}`,
      title: `${greeting()}, ${adminName.split(" ")[0]}`,
      subtitle: `Esto es lo que está pasando hoy en ${storeInfo.name}.`,
    },
    orders: {
      eyebrow: "Operación en vivo",
      title: "Pedidos",
      subtitle: "Revisa, filtra y acompaña cada pedido de principio a fin.",
    },
    tables: {
      eyebrow: "Salón y caja",
      title: "Mesas y cobros",
      subtitle: "Consulta cuánto debe cada mesa, cobra y separa las cuentas pagadas.",
    },
    products: {
      eyebrow: "Tu carta",
      title: "Menú y productos",
      subtitle: "Administra precios, disponibilidad y cada detalle del menú.",
    },
    news: {
      eyebrow: "Comunicación de la sucursal",
      title: "Novedades",
      subtitle:
        "Publica avisos, promociones y anuncios que los clientes verán en esta sucursal.",
    },
    reviews: {
      eyebrow: "Voz del cliente",
      title: "Reseñas",
      subtitle: "Lee y modera las reseñas que tus clientes publican en el sitio.",
    },
    team: {
      eyebrow: "Gente DomiTacos",
      title: "Equipo",
      subtitle: "Turnos, disponibilidad y desempeño de todo el local.",
    },
    reports: {
      eyebrow: "Inteligencia del negocio",
      title: "Reportes",
      subtitle: "Ventas, canales y productos descargables en un clic.",
    },
  };

  const header = headers[view];
  const branchFullName = activeBranch?.name ?? storeInfo.name;
  const branchShortName = branchFullName.replace(/^DomiTacos\s+/i, "");

  return (
    <div className="admin-app">
      <aside className="admin-sidebar">
        <button type="button" className="sidebar-brand" onClick={goHome} aria-label="Ir al inicio">
          <Brand />
        </button>
        <button
          type="button"
          className="store-selector"
          onClick={() => setStoreOpen(true)}
          title="Cambiar de sede"
          aria-label={`Sede actual: ${branchFullName}. Cambiar de sede`}
        >
          <span className="store-selector__icon">
            <Store size={17} />
          </span>
          <span className="store-selector__copy">
            <small>Tu sede</small>
            <strong>{branchShortName}</strong>
          </span>
          <span className="store-selector__change">
            Cambiar
            <ChevronDown size={13} />
          </span>
        </button>

        <nav className="admin-nav" aria-label="Navegación administrador">
          <span className="admin-nav__label">Principal</span>
          {navItems.slice(0, 5).map((item) => (
            <button
              key={item.id}
              type="button"
              className={view === item.id ? "is-active" : ""}
              onClick={() => setView(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.id === "orders" && activeOrders.length > 0 && (
                <b className="admin-nav__badge">{activeOrders.length}</b>
              )}
            </button>
          ))}
          <span className="admin-nav__label admin-nav__label--spaced">Equipo y gestión</span>
          {navItems.slice(5).map((item) => (
            <button
              key={item.id}
              type="button"
              className={view === item.id ? "is-active" : ""}
              onClick={() => setView(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-status">
          <div className="sidebar-status__head">
            <span className="live-dot" />
            <strong>Local abierto</strong>
            <span>{formatSchedule(storeInfo.hours)}</span>
          </div>
          <div className="sidebar-status__meter">
            <span style={{ width: `${kitchenLoad}%` }} />
          </div>
          <small>{kitchenLoad}% de capacidad en cocina</small>
        </div>

        <div className="sidebar-user">
          <Avatar name={adminName} />
          <span>
            <strong>{adminName}</strong>
            <small>Administración</small>
          </span>
          <MoreHorizontal size={17} />
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <button
            type="button"
            className="brand-button admin-topbar__mobile-brand"
            onClick={goHome}
            aria-label="Ir al inicio"
          >
            <Brand />
          </button>
          <div className="admin-topbar__crumb">
            <span>DomiTacos</span>
            <ChevronRight size={13} />
            <strong>{header.title}</strong>
          </div>
          <div className="admin-topbar__actions">
            <span className="open-pill">
              <span className="live-dot" /> En vivo
            </span>
            <div className="admin-role">
              <RoleSwitcher tone="light" />
            </div>
            <div className="admin-notifications" ref={notificationsRef}>
              <button
                type="button"
                className="icon-button icon-button--soft admin-bell"
                aria-label={`Notificaciones: ${unreadNotificationCount} sin leer`}
                aria-expanded={notificationsOpen}
                aria-controls="admin-notifications-panel"
                onClick={() => setNotificationsOpen((open) => !open)}
              >
                <Bell size={18} />
                {unreadNotificationCount > 0 && (
                  <span className="admin-bell__count">
                    {unreadNotificationCount > 99
                      ? "99+"
                      : unreadNotificationCount}
                  </span>
                )}
              </button>
              {notificationsOpen && (
                <section
                  id="admin-notifications-panel"
                  className="admin-notifications__panel"
                  aria-label="Actividad reciente de pedidos"
                >
                  <div className="admin-notifications__head">
                    <div>
                      <span className="eyebrow eyebrow--small">
                        Centro de actividad
                      </span>
                      <h2>Notificaciones</h2>
                    </div>
                    <span className="admin-notifications__live">
                      <span className="live-dot" /> En vivo
                    </span>
                  </div>
                  <div className="admin-notifications__summary">
                    <div>
                      <strong>{orderNotifications.pendingCount}</strong>
                      <span>Pendientes</span>
                    </div>
                    <div>
                      <strong>{orderNotifications.readyCount}</strong>
                      <span>Listos</span>
                    </div>
                    <div>
                      <strong>{orderNotifications.activeCount}</strong>
                      <span>Activos</span>
                    </div>
                  </div>
                  {unreadNotificationCount > 0 && (
                    <button
                      type="button"
                      className="admin-notifications__mark-all"
                      onClick={markAllNotificationsRead}
                    >
                      Marcar todo como leído
                    </button>
                  )}
                  <div className="admin-notifications__list">
                    {orderNotifications.recent.length ? (
                      orderNotifications.recent.map((order) => (
                        <button
                          type="button"
                          className={`admin-notification ${
                            readNotificationIds.has(order.id) ? "is-read" : ""
                          }`}
                          key={order.id}
                          onClick={() => {
                            markNotificationRead(order.id);
                            setSelectedOrderId(order.id);
                            setNotificationsOpen(false);
                          }}
                        >
                          <span
                            className={`admin-notification__marker admin-notification__marker--${order.status}`}
                          >
                            {order.status === "ready" ? (
                              <PackageCheck size={15} />
                            ) : (
                              <Clock3 size={15} />
                            )}
                          </span>
                          <span className="admin-notification__copy">
                            <strong>
                              {order.status === "pending"
                                ? "Pedido nuevo"
                                : order.status === "ready"
                                  ? order.serviceType === "dine_in"
                                    ? "Listo para servir"
                                    : "Listo para domicilio"
                                  : order.status === "picked_up"
                                    ? "Pedido recogido"
                                    : order.status === "on_the_way"
                                      ? "En camino"
                                      : "En preparación"}
                            </strong>
                            <span>
                              {order.code} · {order.customerName}
                            </span>
                            <small>
                              {order.serviceType === "dine_in"
                                ? `Mesa ${order.tableNumber}`
                                : "Domicilio"}{" "}
                              · {timeAgo(order.createdAt)}
                            </small>
                          </span>
                          <ChevronRight size={15} />
                        </button>
                      ))
                    ) : (
                      <div className="admin-notifications__empty">
                        <span><Check size={17} /></span>
                        <strong>Todo al día</strong>
                        <p>No hay pedidos activos que requieran atención.</p>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="admin-notifications__all"
                    onClick={() => {
                      setNotificationsOpen(false);
                      setView("orders");
                    }}
                  >
                    Ver todos los pedidos
                    <ArrowUpRight size={15} />
                  </button>
                </section>
              )}
            </div>
            <Avatar name={adminName} size="sm" />
          </div>
        </header>

        <main className="admin-content">
          <div className="admin-page-head">
            <div>
              <span className="eyebrow eyebrow--small">{header.eyebrow}</span>
              <h1>{header.title}</h1>
              <p>{header.subtitle}</p>
            </div>
            {view === "overview" && (
              <div className="admin-page-head__actions">
                <button type="button" className="btn btn--outline btn--sm" onClick={exportOrders}>
                  <Download size={15} />
                  Exportar
                </button>
                <button type="button" className="btn btn--primary btn--sm" onClick={() => setView("orders")}>
                  Ver pedidos
                  <ArrowUpRight size={15} />
                </button>
              </div>
            )}
            {view === "products" && (
              <button type="button" className="btn btn--primary btn--sm" onClick={() => openEditor()}>
                <Plus size={16} />
                Nuevo producto
              </button>
            )}
            {view === "news" && (
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => {
                  setEditingNews(null);
                  setNewsModalOpen(true);
                }}
              >
                <Plus size={16} />
                Nueva novedad
              </button>
            )}
            {view === "team" && (
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => {
                  setEditingTeamMember(null);
                  setTeamModalOpen(true);
                }}
              >
                <Plus size={16} />
                Agregar al equipo
              </button>
            )}
            {view === "reports" && (
              <button type="button" className="btn btn--primary btn--sm" onClick={exportOrders}>
                <Download size={16} />
                Descargar reporte
              </button>
            )}
          </div>

          {view === "overview" && (
            <Overview
              salesToday={salesToday}
              salesWeek={salesWeek}
              salesMonth={salesMonth}
              pendingTotal={pendingTotal}
              ordersCount={paidOrders.length}
              paidTodayCount={paidTodayCount}
              avgTicket={avgTicket}
              averageMinutes={averageMinutes}
              activeOrders={activeOrders}
              completedOrders={completedOrders}
              onOrder={(order) => setSelectedOrderId(order.id)}
              onShowOrders={() => setView("orders")}
              onShowProducts={() => setView("products")}
            />
          )}
          {view === "orders" && (
            <OrdersView
              orders={state.orders}
              onOrder={(order) => setSelectedOrderId(order.id)}
              onShowProducts={() => setView("products")}
            />
          )}
          {view === "tables" && (
            <TablesView
              orders={state.orders}
              onPay={handlePayTable}
              onReopen={handleReopenTable}
            />
          )}
          {view === "products" && (
            <ProductsView
              products={state.products}
              onEdit={openEditor}
              onDelete={setDeletingProduct}
              onDuplicate={(product) => {
                void saveProduct({
                  ...product,
                  id: `product-${Date.now()}`,
                  name: `${product.name} (copia)`,
                  popular: false,
                  badge: "Nuevo",
                });
                notify(`${product.name} duplicado en el menú`);
              }}
              onToggle={(product) => {
                void toggleProductAvailability(product.id);
                notify(
                  `${product.name} ${product.available ? "marcado como agotado" : "disponible de nuevo"}`,
                  "info",
                );
              }}
            />
          )}
          {view === "news" && (
            <NewsAdminView
              news={state.branchNews.filter(
                (item) => item.branchId === state.activeBranchId,
              )}
              branchName={activeBranch?.name ?? storeInfo.name}
              onCreate={() => {
                setEditingNews(null);
                setNewsModalOpen(true);
              }}
              onEdit={(item) => {
                setEditingNews(item);
                setNewsModalOpen(true);
              }}
              onDelete={setDeletingNews}
            />
          )}
          {view === "reviews" && (
            <ReviewsAdminView
              reviews={state.reviews}
              onDelete={setDeletingReview}
            />
          )}
          {view === "team" && (
            <TeamView
              staff={state.staff}
              onToggleStatus={toggleStaffStatus}
              onEdit={(member) => {
                setEditingTeamMember(member);
                setTeamModalOpen(true);
              }}
              onRemove={setRemovingTeamMember}
            />
          )}
          {view === "reports" && (
            <ReportsView
              orders={paidOrders}
              sales={sales}
              dineInCount={dineInCount}
              deliveryCount={deliveryCount}
              onExport={exportOrders}
            />
          )}
        </main>
      </div>

      <AdminMobileNav view={view} onChange={setView} ordersCount={activeOrders.length} />

      <OrderDetailDrawer
        order={selectedOrder}
        onClose={() => setSelectedOrderId(null)}
        productImage={(id) => productById(id)?.image ?? ""}
        onPay={handlePayOrder}
        onWhatsAppConfirm={confirmWhatsApp}
        onTrack={(order) => {
          setTrackingOrderId(order.id);
          setSelectedOrderId(order.id);
        }}
      />
      <AdminTrackingModal
        order={trackingOrder}
        onClose={() => setTrackingOrderId(null)}
      />

      <Modal
        open={storeOpen}
        onClose={() => setStoreOpen(false)}
        className="store-modal"
        label="Información de la sucursal"
      >
        <div className="store-modal__head">
          <span className="store-modal__icon">
            <Store size={22} />
          </span>
          <div>
            <span className="eyebrow eyebrow--small">Sede actual</span>
            <h2>{storeInfo.name}</h2>
          </div>
          <button
            type="button"
            className="icon-button store-modal__close"
            onClick={() => setStoreOpen(false)}
            aria-label="Cerrar información de la sede"
            title="Cerrar"
          >
            <X size={18} />
          </button>
        </div>
        <div className="store-modal__rows">
          <div>
            <MapPin size={16} />
            <span>
              <small>Dirección</small>
              <strong>{storeInfo.address}</strong>
              <em>{storeInfo.city}</em>
            </span>
          </div>
          <div>
            <Phone size={16} />
            <span>
              <small>Teléfono</small>
              <strong>{storeInfo.phone}</strong>
            </span>
          </div>
          <div>
            <Clock3 size={16} />
            <span>
              <small>Horario</small>
              {parseSchedule(storeInfo.hours).map((row) => (
                <strong key={`${row.days}-${row.hours}`}>
                  {row.days}: {row.hours}
                </strong>
              ))}
            </span>
          </div>
          <div>
            <Bike size={16} />
            <span>
              <small>Domicilio</small>
              <strong>{money(storeInfo.deliveryFee ?? 0)}</strong>
              <em>Costo fijo por pedido a domicilio</em>
            </span>
          </div>
          <div>
            <UtensilsCrossed size={16} />
            <span>
              <small>Salón</small>
              <strong>{TABLES.length} mesas · Salón, terraza y barra</strong>
            </span>
          </div>
        </div>

        <div className="store-branches">
          <div className="store-branches__head">
            <span>
              <strong>Sedes</strong>
              <small>
                Selecciona la sede que quieres administrar. El panel mostrará el
                menú, pedidos, equipo y novedades de esa sede.
              </small>
            </span>
            {state.role === "superadmin" && (
              <button
                type="button"
                className="btn btn--ghost btn--small"
                onClick={() => setNewBranchOpen(true)}
              >
                <Plus size={14} />
                Nueva sede
              </button>
            )}
          </div>
          <div className="store-branches__list">
            {[...state.branches]
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((branch) => {
                const isSelected = branch.id === state.activeBranchId;
                return (
                  <div
                    key={branch.id}
                    className={`store-branch ${isSelected ? "is-active" : ""} ${!branch.isActive ? "is-inactive" : ""}`}
                  >
                    <button
                      type="button"
                      className="store-branch__select"
                      disabled={!branch.isActive}
                      onClick={() => {
                        if (isSelected || !branch.isActive) return;
                        void switchBranch(branch.id).then(() => {
                          notify(`Ahora administras ${branch.name}`);
                        });
                      }}
                    >
                      <span className="store-branch__mark">
                        {isSelected ? <Check size={14} /> : <Store size={14} />}
                      </span>
                      <span className="store-branch__copy">
                        <strong>
                          {branch.name}
                          {branch.isNew && <em>Nueva</em>}
                          {!branch.isActive && <em>Inactiva</em>}
                        </strong>
                        <small>{branch.address} · {branch.city}</small>
                      </span>
                      <span className="store-branch__state">
                        {isSelected ? "Administrando" : branch.isActive ? "Seleccionar sede" : "Inactiva"}
                      </span>
                    </button>
                    {state.role === "superadmin" && (
                      <button
                        type="button"
                        className="btn btn--ghost btn--small store-branch__toggle"
                        disabled={isSelected}
                        onClick={() => {
                          void updateBranch({
                            ...branch,
                            isActive: !branch.isActive,
                          }).then(() => {
                            notify(
                              branch.isActive
                                ? `${branch.name} fue desactivada.`
                                : `${branch.name} fue activada.`,
                            );
                          }).catch(() => {
                            notify("No se pudo actualizar la sede.", "error");
                          });
                        }}
                      >
                        {branch.isActive ? "Desactivar" : "Activar"}
                      </button>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
        <div className="store-modal__actions">
          <button type="button" className="btn btn--ghost" onClick={() => setStoreOpen(false)}>
            Cerrar
          </button>
          <button
            type="button"
            className="btn btn--outline"
            onClick={() => {
              setStoreOpen(false);
              setSettingsOpen(true);
            }}
          >
            <Pencil size={15} />
            Administrar sede
          </button>
          <a
            className="btn btn--primary"
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              `${storeInfo.address}, ${storeInfo.city}`,
            )}`}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={15} />
            Ver en mapas
          </a>
        </div>
      </Modal>

      <StoreSettingsModal
        open={settingsOpen}
        info={storeInfo}
        onClose={() => setSettingsOpen(false)}
        onSave={async (info) => {
          try {
            await updateStoreInfo(info);
            notify("Datos del local actualizados");
            setSettingsOpen(false);
          } catch {
            notify("No se pudieron guardar los datos del local", "error");
          }
        }}
      />

      <NewBranchModal
        open={newBranchOpen}
        nextSortOrder={(state.branches.reduce((max, branch) => Math.max(max, branch.sortOrder), 0) || 0) + 1}
        onClose={() => setNewBranchOpen(false)}
        onSave={async (branch) => {
          try {
            await createBranch(branch);
            notify(`Sede ${branch.name} creada`);
            setNewBranchOpen(false);
          } catch {
            notify("No se pudo crear la sede", "error");
          }
        }}
      />

      <StaffModal
        open={teamModalOpen}
        member={editingTeamMember}
        onClose={() => {
          setTeamModalOpen(false);
          setEditingTeamMember(null);
        }}
        onSave={saveTeamMember}
      />

      <Modal
        open={Boolean(removingTeamMember)}
        onClose={() => {
          if (!removingTeamMemberBusy) setRemovingTeamMember(null);
        }}
        className="confirm-modal"
        label="Confirmar retiro de personal"
      >
        {removingTeamMember && (
          <>
            <span className="confirm-modal__icon">
              <Trash2 size={22} />
            </span>
            <h2>¿Quitar a {removingTeamMember.name} del equipo?</h2>
            <p>
              Se eliminará su ficha del roster y, si tiene una cuenta vinculada,
              perderá los permisos de personal. La cuenta de acceso no se borra y
              el historial de pedidos se conserva.
            </p>
            <div className="confirm-modal__actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => setRemovingTeamMember(null)}
                disabled={removingTeamMemberBusy}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => void confirmRemoveTeamMember()}
                disabled={removingTeamMemberBusy}
              >
                {removingTeamMemberBusy ? "Retirando…" : "Quitar del equipo"}
              </button>
            </div>
          </>
        )}
      </Modal>

      <ProductEditor
        open={editorOpen}
        product={editingProduct}
        onClose={() => {
          setEditorOpen(false);
          setEditingProduct(null);
        }}
        onSave={(product) => {
          void saveProduct(product);
          const shared = isSharedProduct(product);
          notify(
            editingProduct
              ? shared
                ? "Producto actualizado en todas las sedes"
                : "Producto actualizado solo en esta sede"
              : shared
                ? "Producto agregado al menú de todas las sedes"
                : "Producto adicional agregado solo a esta sede",
          );
          setEditorOpen(false);
          setEditingProduct(null);
        }}
      />

      <Modal
        open={Boolean(deletingProduct)}
        onClose={() => setDeletingProduct(null)}
        className="confirm-modal"
        label="Cerrar confirmación"
      >
        {deletingProduct && (
          <>
            <span className="confirm-modal__icon">
              <Trash2 size={22} />
            </span>
            <h2>¿Eliminar {deletingProduct.name}?</h2>
            <p>
              {deletingProduct.isShared === false
                ? "Saldrá del menú de esta sede. Los pedidos anteriores no se verán afectados."
                : "Saldrá del menú compartido en todas las sedes. Los pedidos anteriores no se verán afectados."}
            </p>
            <div className="confirm-modal__actions">
              <button type="button" className="btn btn--ghost" onClick={() => setDeletingProduct(null)}>
                Cancelar
              </button>
              <button type="button" className="btn btn--danger" onClick={handleDelete}>
                Sí, eliminar
              </button>
            </div>
          </>
        )}
      </Modal>

      <Modal
        open={Boolean(deletingReview)}
        onClose={() => setDeletingReview(null)}
        className="confirm-modal"
        label="Cerrar confirmación"
      >
        {deletingReview && (
          <>
            <span className="confirm-modal__icon">
              <Trash2 size={22} />
            </span>
            <h2>¿Eliminar esta reseña?</h2>
            <p>
              La reseña de <strong>{deletingReview.name}</strong> dejará de mostrarse
              a los clientes en el sitio.
            </p>
            <div className="confirm-modal__actions">
              <button type="button" className="btn btn--ghost" onClick={() => setDeletingReview(null)}>
                Cancelar
              </button>
              <button type="button" className="btn btn--danger" onClick={handleDeleteReview}>
                Sí, eliminar
              </button>
            </div>
          </>
        )}
      </Modal>

      <NewsEditorModal
        open={newsModalOpen}
        news={editingNews}
        branchId={state.activeBranchId}
        branchName={activeBranch?.name ?? storeInfo.name}
        otherBranches={otherBranches}
        onClose={() => {
          setNewsModalOpen(false);
          setEditingNews(null);
        }}
        onSave={saveNewsItem}
      />

      <Modal
        open={Boolean(deletingNews)}
        onClose={() => setDeletingNews(null)}
        className="confirm-modal"
        label="Confirmar eliminación de novedad"
      >
        {deletingNews && (
          <>
            <span className="confirm-modal__icon">
              <Trash2 size={22} />
            </span>
            <h2>¿Eliminar esta novedad?</h2>
            <p>
              <strong>{deletingNews.title}</strong> dejará de mostrarse a los
              clientes de esta sucursal.
            </p>
            <div className="confirm-modal__actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => setDeletingNews(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => void confirmDeleteNews()}
              >
                Sí, eliminar
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}

function NewsAdminView({
  news,
  branchName,
  onCreate,
  onEdit,
  onDelete,
}: {
  news: BranchNews[];
  branchName: string;
  onCreate: () => void;
  onEdit: (item: BranchNews) => void;
  onDelete: (item: BranchNews) => void;
}) {
  const sorted = [...news].sort((a, b) => b.publishedAt - a.publishedAt);
  const activeCount = news.filter((item) => item.isActive).length;
  const dateFormatter = new Intl.DateTimeFormat("es-CO", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  return (
    <div className="news-admin">
      <div className="team-summary news-admin__summary">
        <div>
          <span className="team-summary__icon">
            <Megaphone size={19} />
          </span>
          <span>
            <small>Novedades publicadas</small>
            <strong>{news.length}</strong>
          </span>
        </div>
        <div>
          <span className="team-summary__icon team-summary__icon--green">
            <Check size={19} />
          </span>
          <span>
            <small>Visibles en el sitio</small>
            <strong>{activeCount}</strong>
          </span>
        </div>
        <div>
          <span className="team-summary__icon team-summary__icon--orange">
            <Store size={19} />
          </span>
          <span>
            <small>Sucursal</small>
            <strong className="news-admin__branch">{branchName}</strong>
          </span>
        </div>
      </div>

      {sorted.length === 0 ? (
        <div className="reviews-admin__empty">
          <Megaphone size={22} />
          <strong>Aún no hay novedades en esta sucursal</strong>
          <p>
            Publica promociones, avisos de horario o lanzamientos para que los
            clientes los vean al entrar a pedir.
          </p>
          <button type="button" className="btn btn--primary btn--sm" onClick={onCreate}>
            <Plus size={15} />
            Crear primera novedad
          </button>
        </div>
      ) : (
        <div className="news-admin__grid">
          {sorted.map((item) => (
            <article
              key={item.id}
              className={`news-admin-card ${item.isActive ? "" : "is-hidden"}`}
            >
              <div className="news-admin-card__head">
                <span className="news-admin-card__icon">
                  <Megaphone size={17} />
                </span>
                <span className="news-admin-card__status">
                  {item.isActive ? "Publicada" : "Oculta"}
                </span>
              </div>
              {item.imageUrl && (
                <div className="news-admin-card__media">
                  <img
                    src={item.imageUrl}
                    alt={`Imagen de la novedad: ${item.title}`}
                    loading="lazy"
                    decoding="async"
                  />
                </div>
              )}
              {item.badge && (
                <span className="news-admin-card__badge">{item.badge}</span>
              )}
              <h3>{item.title}</h3>
              <p>{item.body}</p>
              <div className="news-admin-card__meta">
                <span>
                  <Clock3 size={13} />
                  {dateFormatter.format(item.publishedAt)}
                </span>
                {item.ctaLabel && (
                  <span>
                    <ArrowUpRight size={13} />
                    {item.ctaLabel}
                  </span>
                )}
              </div>
              <div className="news-admin-card__actions">
                <button
                  type="button"
                  className="btn btn--outline btn--sm"
                  onClick={() => onEdit(item)}
                >
                  <Pencil size={14} />
                  Editar
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm news-admin-card__delete"
                  onClick={() => onDelete(item)}
                >
                  <Trash2 size={14} />
                  Eliminar
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function NewsEditorModal({
  open,
  news,
  branchId,
  branchName,
  otherBranches,
  onClose,
  onSave,
}: {
  open: boolean;
  news: BranchNews | null;
  branchId: string;
  branchName: string;
  otherBranches: Branch[];
  onClose: () => void;
  onSave: (
    item: Omit<BranchNews, "id" | "publishedAt"> & { id?: string },
    options: { branchIds?: string[] },
  ) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [badge, setBadge] = useState("");
  const [ctaLabel, setCtaLabel] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [alsoOtherBranches, setAlsoOtherBranches] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { uploadBranchNewsImage } = useApp();
  const imageInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(news?.title ?? "");
    setBody(news?.body ?? "");
    setBadge(news?.badge ?? "");
    setCtaLabel(news?.ctaLabel ?? "");
    setImageUrl(news?.imageUrl ?? "");
    setIsActive(news?.isActive ?? true);
    setAlsoOtherBranches(false);
    setUploading(false);
    setError(null);
  }, [open, news]);

  const handleImageFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const url = await uploadBranchNewsImage(branchId, file);
      setImageUrl(url);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "No se pudo subir la imagen.",
      );
    } finally {
      setUploading(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (title.trim().length < 2 || body.trim().length < 4) {
      setError("Escribe un título y un mensaje para los clientes.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const cleanImage = imageUrl.trim();
      const sendImage = cleanImage.length > 0 || Boolean(news?.imageUrl);
      const targetBranchIds =
        !news && alsoOtherBranches && otherBranches.length > 0
          ? [branchId, ...otherBranches.map((branch) => branch.id)]
          : undefined;
      await onSave(
        {
          ...(news ? { id: news.id } : {}),
          branchId,
          title: title.trim(),
          body: body.trim(),
          badge: badge.trim() || undefined,
          ctaLabel: ctaLabel.trim() || undefined,
          ...(sendImage ? { imageUrl: cleanImage } : {}),
          isActive,
        },
        { branchIds: targetBranchIds },
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo guardar la novedad. Inténtalo de nuevo.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      className="staff-modal news-modal"
      label={news ? "Editar novedad" : "Nueva novedad"}
    >
      <form onSubmit={submit}>
        <div className="staff-modal__head">
          <span className="confirm-modal__icon">
            <Megaphone size={22} />
          </span>
          <h2>{news ? "Editar novedad" : "Nueva novedad"}</h2>
          <p>
            {alsoOtherBranches && !news && otherBranches.length > 0
              ? "Se publicará en las novedades de "
              : "Se mostrará en la sección de novedades de "}
            <strong>{branchName}</strong>
            {alsoOtherBranches && !news && otherBranches.length > 0 ? (
              <>
                {" "}
                y{" "}
                <strong>
                  {otherBranches.map((branch) => branch.name).join(", ")}
                </strong>
              </>
            ) : null}
            .
          </p>
        </div>

        <label className="form-field">
          <span>Título</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Ej. Nuevo horario de fin de semana"
            maxLength={90}
            required
            minLength={2}
          />
        </label>
        <label className="form-field">
          <span>Mensaje</span>
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder="Cuéntales a los clientes qué hay de nuevo, promociones, horarios especiales o avisos importantes."
            rows={4}
            maxLength={320}
            required
            minLength={4}
          />
        </label>
        <div className="form-row">
          <label className="form-field">
            <span>Etiqueta (opcional)</span>
            <input
              value={badge}
              onChange={(event) => setBadge(event.target.value)}
              placeholder="Ej. Nuevo, Promo"
              maxLength={24}
            />
          </label>
          <label className="form-field">
            <span>Texto del botón (opcional)</span>
            <input
              value={ctaLabel}
              onChange={(event) => setCtaLabel(event.target.value)}
              placeholder="Ej. Ver menú"
              maxLength={28}
            />
          </label>
        </div>
        <div className="news-modal__image">
          <span className="news-modal__image-label">Imagen (opcional)</span>
          {imageUrl ? (
            <div className="news-modal__image-preview">
              <img src={imageUrl} alt="Vista previa de la novedad" />
            </div>
          ) : null}
          <input
            ref={imageInputRef}
            type="file"
            accept={PRODUCT_IMAGE_ACCEPT}
            className="editor-image-input"
            onChange={(event) => void handleImageFile(event)}
            aria-label="Subir imagen de la novedad"
            disabled={uploading || saving}
          />
          <div className="news-modal__image-actions">
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() => imageInputRef.current?.click()}
              disabled={uploading || saving}
            >
              <ImagePlus size={15} />
              {uploading
                ? "Subiendo…"
                : imageUrl
                  ? "Cambiar imagen"
                  : "Subir imagen"}
            </button>
            {imageUrl ? (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setImageUrl("")}
                disabled={uploading || saving}
              >
                <Trash2 size={14} />
                Quitar imagen
              </button>
            ) : null}
          </div>
          <small className="news-modal__image-hint">
            JPG, PNG o WebP. Se muestra en la novedad de la sucursal; los menús
            y promociones se ven completos.
          </small>
        </div>
        <label className="news-modal__toggle">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(event) => setIsActive(event.target.checked)}
          />
          <span>
            <strong>Visible para los clientes</strong>
            <small>Si lo desactivas, la novedad se guarda pero no se muestra.</small>
          </span>
        </label>
        {!news && otherBranches.length > 0 && (
          <label className="news-modal__toggle">
            <input
              type="checkbox"
              checked={alsoOtherBranches}
              onChange={(event) => setAlsoOtherBranches(event.target.checked)}
            />
            <span>
              <strong>
                {otherBranches.length === 1
                  ? "Agregar la misma novedad en ambas sedes"
                  : "Agregar la misma novedad en todas las sedes"}
              </strong>
              <small>
                {otherBranches.length === 1
                  ? `Se publicará una copia en ${otherBranches[0].name} con el mismo contenido e imagen.`
                  : `Se publicará una copia en ${otherBranches
                      .map((branch) => branch.name)
                      .join(", ")} con el mismo contenido e imagen.`}
              </small>
            </span>
          </label>
        )}
        {error && (
          <p className="news-modal__error" role="alert">
            {error}
          </p>
        )}
        <div className="staff-modal__actions">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={onClose}
            disabled={saving || uploading}
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="btn btn--primary"
            disabled={
              saving ||
              uploading ||
              title.trim().length < 2 ||
              body.trim().length < 4
            }
          >
            {saving
              ? "Guardando…"
              : news
                ? "Guardar cambios"
                : alsoOtherBranches && otherBranches.length > 0
                  ? otherBranches.length === 1
                    ? "Publicar en ambas sedes"
                    : "Publicar en todas las sedes"
                  : "Publicar novedad"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ReviewsAdminView({
  reviews,
  onDelete,
}: {
  reviews: Review[];
  onDelete: (review: Review) => void;
}) {
  const sorted = [...reviews].sort((a, b) => b.createdAt - a.createdAt);
  const average = reviews.length
    ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length
    : 0;
  const verified = reviews.filter((review) => review.verified).length;
  const dateFormatter = new Intl.DateTimeFormat("es-CO", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  return (
    <div className="reviews-admin">
      <div className="team-summary reviews-admin__summary">
        <div>
          <span className="team-summary__icon"><MessageCircle size={19} /></span>
          <span>
            <small>Reseñas publicadas</small>
            <strong>{reviews.length}</strong>
          </span>
        </div>
        <div>
          <span className="team-summary__icon team-summary__icon--orange"><Star size={19} /></span>
          <span>
            <small>Calificación promedio</small>
            <strong>{average.toFixed(1)}</strong>
          </span>
        </div>
        <div>
          <span className="team-summary__icon team-summary__icon--green"><BadgeCheckIcon /></span>
          <span>
            <small>Clientes verificados</small>
            <strong>{verified}</strong>
          </span>
        </div>
      </div>

      {sorted.length === 0 ? (
        <div className="reviews-admin__empty">
          <Star size={22} />
          <strong>Aún no hay reseñas</strong>
          <p>Cuando tus clientes publiquen una reseña, aparecerá aquí.</p>
        </div>
      ) : (
        <div className="team-grid reviews-admin__grid">
          {sorted.map((review) => (
            <article className="team-card reviews-admin-card" key={review.id}>
              <div className="team-card__head">
                <Avatar name={review.name} />
                <span>
                  <strong>{review.name}</strong>
                  <small>{dateFormatter.format(review.createdAt)}</small>
                </span>
                <span className="reviews-admin-card__rating">
                  <Star size={12} fill="currentColor" />
                  {review.rating}.0
                </span>
              </div>
              <div className="reviews-admin-card__stars" aria-label={`${review.rating} de 5 estrellas`}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    size={13}
                    fill={review.rating >= star ? "currentColor" : "none"}
                  />
                ))}
              </div>
              <p className="reviews-admin-card__comment">“{review.comment}”</p>
              <div className="team-card__meta reviews-admin-card__meta">
                <span>
                  <MessageCircle size={13} />
                  {review.verified ? "Cliente verificado" : "Reseña de la comunidad"}
                </span>
                {review.orderId && (
                  <span>
                    <ClipboardList size={13} />
                    Pedido asociado
                  </span>
                )}
              </div>
              <button
                type="button"
                className="btn btn--outline btn--sm team-card__action reviews-admin-card__delete"
                onClick={() => onDelete(review)}
              >
                <Trash2 size={14} />
                Eliminar reseña
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function BadgeCheckIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2.8l2.2 1.6 2.7-.1.9 2.5 2.2 1.5-.8 2.6.8 2.6-2.2 1.5-.9 2.5-2.7-.1L12 21.2l-2.2-1.6-2.7.1-.9-2.5-2.2-1.5.8-2.6-.8-2.6 2.2-1.5.9-2.5 2.7.1L12 2.8Z"
        fill="currentColor"
      />
      <path d="M8.6 12.2l2.2 2.2 4.6-4.7" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function TeamView({
  staff,
  onToggleStatus,
  onEdit,
  onRemove,
}: {
  staff: StaffMember[];
  onToggleStatus: (id: string) => void;
  onEdit: (member: StaffMember) => void;
  onRemove: (member: StaffMember) => void;
}) {
  const { state } = useApp();
  const statusLabel: Record<StaffStatus, string> = {
    active: "En turno",
    break: "En descanso",
    off: "Fuera de turno",
  };
  const active = staff.filter((member) => member.status === "active");
  const rating =
    staff.filter((member) => member.rating).reduce((sum, member) => sum + (member.rating ?? 0), 0) /
    Math.max(1, staff.filter((member) => member.rating).length);

  const branches = state.branches.length ? state.branches : seedBranches;
  const branchNameById = (id: string | undefined) =>
    branches.find((branch) => branch.id === (id ?? state.activeBranchId))
      ?.name ?? id ?? "";

  return (
    <div className="team-view">
      <div className="team-summary">
        <div>
          <span className="team-summary__icon"><Users size={19} /></span>
          <span>
            <small>En el equipo</small>
            <strong>{staff.length}</strong>
          </span>
        </div>
        <div>
          <span className="team-summary__icon team-summary__icon--green"><Check size={19} /></span>
          <span>
            <small>En turno ahora</small>
            <strong>{active.length}</strong>
          </span>
        </div>
        <div>
          <span className="team-summary__icon team-summary__icon--orange"><StarIcon /></span>
          <span>
            <small>Calificación promedio</small>
            <strong>{rating.toFixed(1)}</strong>
          </span>
        </div>
      </div>

      <div className="team-grid">
        {staff.map((member) => (
          <article className="team-card" key={member.id}>
            <div className="team-card__head">
              <Avatar name={member.name} />
              <span>
                <strong>{member.name}</strong>
                <small>{member.role}</small>
              </span>
              <span className={`staff-status staff-status--${member.status}`}>
                <i />
                {statusLabel[member.status]}
              </span>
            </div>
            <div className="team-card__meta">
              <span>
                <Clock3 size={13} />
                {staffShiftLabel(member.shift)}
              </span>
              <span>
                <Phone size={13} />
                {member.phone}
              </span>
              <span className="team-card__branch">
                <Store size={13} />
                {branchNameById(member.branchId)}
              </span>
            </div>
            <div className="team-card__stats">
              <span>
                <small>{member.role === "Domiciliario" ? "Entregas" : "Estado"}</small>
                <strong>{member.role === "Domiciliario" ? member.deliveries : statusLabel[member.status]}</strong>
              </span>
              <span>
                <small>Calificación</small>
                <strong>{member.rating ? `${member.rating.toFixed(1)} ★` : "—"}</strong>
              </span>
            </div>
            <button type="button" className="btn btn--outline btn--sm team-card__action" onClick={() => onToggleStatus(member.id)}>
              {member.status === "active" ? "Poner en descanso" : member.status === "break" ? "Cerrar turno" : "Iniciar turno"}
            </button>
            <div className="team-card__admin-actions">
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => onEdit(member)}
              >
                <Pencil size={13} />
                Editar turno
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm team-card__remove"
                onClick={() => onRemove(member)}
              >
                <Trash2 size={13} />
                Quitar
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function StarIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2.6l2.95 5.98 6.6.96-4.77 4.65 1.13 6.57L12 17.66l-5.91 3.1 1.13-6.57L2.45 9.54l6.6-.96L12 2.6Z"
        fill="currentColor"
      />
    </svg>
  );
}

function ReportsView({
  orders,
  sales,
  dineInCount,
  deliveryCount,
  onExport,
}: {
  orders: Order[];
  sales: number;
  dineInCount: number;
  deliveryCount: number;
  onExport: () => void;
}) {
  const topProducts = useMemo(() => {
    const map = new Map<string, { name: string; quantity: number; revenue: number }>();
    orders.forEach((order) => {
      order.items.forEach((item) => {
        const current = map.get(item.productId) ?? { name: item.name, quantity: 0, revenue: 0 };
        current.quantity += item.quantity;
        current.revenue += item.price * item.quantity;
        map.set(item.productId, current);
      });
    });
    return [...map.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 6);
  }, [orders]);

  const paidCount = orders.filter((order) => Boolean(order.paidAt)).length;
  const averageTicket = paidCount ? Math.round(sales / paidCount) : 0;
  const maxQuantity = Math.max(1, ...topProducts.map((product) => product.quantity));
  const dineInShare = orders.length ? Math.round((dineInCount / orders.length) * 100) : 0;

  const exportProducts = () => {
    const rows: Array<Array<string | number>> = [
      ["Producto", "Unidades", "Ingresos"],
      ...topProducts.map((product) => [product.name, product.quantity, product.revenue]),
    ];
    downloadFile(`domitacos-productos-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows));
  };

  return (
    <div className="reports-view">
      <div className="report-kpis">
        <article className="report-kpi report-kpi--red">
          <span className="report-kpi__icon"><Wallet size={19} /></span>
          <small>Ventas cobradas</small>
          <strong>{money(sales)}</strong>
          <span className="report-kpi__hint">Pedidos pagados y entregados</span>
        </article>
        <article className="report-kpi report-kpi--orange">
          <span className="report-kpi__icon"><ClipboardList size={19} /></span>
          <small>Ticket promedio</small>
          <strong>{money(averageTicket)}</strong>
          <span className="report-kpi__hint">{orders.length} pedidos pagados analizados</span>
        </article>
        <article className="report-kpi report-kpi--green">
          <span className="report-kpi__icon"><UtensilsCrossed size={19} /></span>
          <small>Consumo en mesa</small>
          <strong>{dineInShare}%</strong>
          <span className="report-kpi__hint">{dineInCount} pedidos en el local</span>
        </article>
        <article className="report-kpi report-kpi--blue">
          <span className="report-kpi__icon"><Bike size={19} /></span>
          <small>Domicilios</small>
          <strong>{deliveryCount}</strong>
          <span className="report-kpi__hint">Pedidos a domicilio</span>
        </article>
      </div>

      <div className="report-grid">
        <section className="report-card">
          <div className="report-card__head">
            <div>
              <span className="eyebrow eyebrow--small">Más vendidos</span>
              <h3>Productos estrella</h3>
            </div>
            <button type="button" className="btn btn--ghost btn--sm" onClick={exportProducts}>
              <Download size={14} />
              CSV
            </button>
          </div>
          <div className="report-bars">
            {topProducts.map((product) => (
              <div className="report-bar" key={product.name}>
                <div>
                  <strong>{product.name}</strong>
                  <span>{product.quantity} uds · {money(product.revenue)}</span>
                </div>
                <div className="report-bar__track">
                  <span style={{ width: `${(product.quantity / maxQuantity) * 100}%` }} />
                </div>
              </div>
            ))}
            {topProducts.length === 0 && <p className="report-empty">Aún no hay ventas registradas.</p>}
          </div>
        </section>

        <section className="report-card">
          <div className="report-card__head">
            <div>
              <span className="eyebrow eyebrow--small">Canales</span>
              <h3>Mesa vs. domicilio</h3>
            </div>
          </div>
          <div className="channel-split">
            <div className="channel-split__visual" style={{ ["--share" as string]: `${dineInShare}%` }}>
              <span>{dineInShare}%</span>
              <small>en mesa</small>
            </div>
            <div className="channel-split__legend">
              <span>
                <i className="channel-dot channel-dot--table" />
                En mesa <strong>{dineInCount}</strong>
              </span>
              <span>
                <i className="channel-dot channel-dot--delivery" />
                A domicilio <strong>{deliveryCount}</strong>
              </span>
            </div>
          </div>
          <div className="report-card__note">
            <InfoIcon />
            Solo se incluyen pedidos con pago registrado en caja, mesa o domicilio.
          </div>
        </section>

        <section className="report-card report-card--wide">
          <div className="report-card__head">
            <div>
              <span className="eyebrow eyebrow--small">Exportación</span>
              <h3>Reportes listos para descargar</h3>
            </div>
            <button type="button" className="btn btn--primary btn--sm" onClick={onExport}>
              <Download size={15} />
              Descargar todo
            </button>
          </div>
          <div className="export-grid">
            <button type="button" className="export-card" onClick={onExport}>
              <span className="export-card__icon"><ClipboardList size={18} /></span>
              <span>
                <strong>Pedidos detallados</strong>
                <small>Servicio, mesa, cliente, estado y totales</small>
              </span>
              <Download size={15} />
            </button>
            <button type="button" className="export-card" onClick={exportProducts}>
              <span className="export-card__icon export-card__icon--orange"><Flame size={18} /></span>
              <span>
                <strong>Ventas por producto</strong>
                <small>Unidades e ingresos por plato</small>
              </span>
              <Download size={15} />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

function InfoIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
      <path d="M12 10.6v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="7.6" r="1.2" fill="currentColor" />
    </svg>
  );
}

function NewBranchModal({
  open,
  onClose,
  onSave,
  nextSortOrder,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (branch: import("../types").Branch) => Promise<void>;
  nextSortOrder: number;
}) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("Zipaquirá, Cundinamarca");
  const [phone, setPhone] = useState("");
  const [deliveryFee, setDeliveryFee] = useState("6000");
  const [schedules, setSchedules] = useState([{ days: "Lunes a domingo", hours: "12:00 p.m. – 10:00 p.m." }]);
  const [isActive, setIsActive] = useState(true);
  const [isNew, setIsNew] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setAddress("");
    setCity("Zipaquirá, Cundinamarca");
    setPhone("");
    setDeliveryFee("6000");
    setSchedules([{ days: "Lunes a domingo", hours: "12:00 p.m. – 10:00 p.m." }]);
    setIsActive(true);
    setIsNew(true);
  }, [open]);

  const updateSchedule = (index: number, patch: Partial<{ days: string; hours: string }>) => {
    setSchedules((current) => current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)));
  };
  const scheduleRowError = (row: { days: string; hours: string }): string | null =>
    validateScheduleEntry(row.days || "Lunes a domingo", row.hours);
  const hasInvalidSchedule = schedules.some((row) => scheduleRowError(row) !== null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanSchedules = schedules.map((row) => ({ days: row.days.trim(), hours: row.hours.trim() }));
    const invalidRow = cleanSchedules.find((row) => validateScheduleEntry(row.days || "Lunes a domingo", row.hours) !== null);
    const id = name
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
    if (name.trim().length < 2 || address.trim().length < 5 || cleanSchedules.length === 0 || invalidRow || !id) return;
    setSaving(true);
    try {
      await onSave({
        id,
        name: name.trim(),
        address: address.trim(),
        city: city.trim() || "Zipaquirá, Cundinamarca",
        phone: phone.trim(),
        hours: cleanSchedules.map((row) => (row.days || "Lunes a domingo") + "||" + row.hours).join("\n"),
        deliveryFee: Math.max(0, Math.round(Number(deliveryFee) || 0)),
        isActive,
        isNew,
        sortOrder: nextSortOrder,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} className="staff-modal" label="Nueva sede">
      <form onSubmit={submit}>
        <div className="staff-modal__head">
          <span className="confirm-modal__icon"><Store size={22} /></span>
          <h2>Nueva sede</h2>
          <p>Crea una sede para operar desde el panel. Solo el superadministrador puede activarla o crearla.</p>
        </div>
        <label className="form-field">
          <span>Nombre de la sede</span>
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="DomiTacos Zipaquirá Norte" required minLength={2} />
        </label>
        <label className="form-field">
          <span>Dirección</span>
          <input value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Carrera 9 # 12-40" required minLength={5} />
        </label>
        <div className="form-row">
          <label className="form-field">
            <span>Ciudad o zona</span>
            <input value={city} onChange={(event) => setCity(event.target.value)} placeholder="Zipaquirá, Cundinamarca" />
          </label>
          <label className="form-field">
            <span>Teléfono</span>
            <input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="321 995 4827" inputMode="tel" />
          </label>
          <label className="form-field">
            <span>Costo de domicilio</span>
            <input value={deliveryFee} onChange={(event) => setDeliveryFee(event.target.value.replace(/[^\d]/g, ""))} placeholder="6000" inputMode="numeric" />
          </label>
        </div>
        <div className="store-schedule">
          <div className="store-schedule__head">
            <span>Horarios de atención</span>
            <button type="button" className="store-schedule__add" onClick={() => setSchedules((current) => [...current, { days: "", hours: "" }])}>
              <Plus size={13} /> Agregar franja
            </button>
          </div>
          {schedules.map((row, index) => (
            <div className="store-schedule__row" key={index}>
              <label className="form-field">
                <span>Días</span>
                <input value={row.days} onChange={(event) => updateSchedule(index, { days: event.target.value })} placeholder="Ej. Lunes a jueves" />
              </label>
              <label className="form-field">
                <span>Horario</span>
                <input value={row.hours} onChange={(event) => updateSchedule(index, { hours: event.target.value })} placeholder="Ej. 12:00 p.m. – 10:00 p.m." required={index === 0} />
              </label>
              <button type="button" className="icon-button icon-button--soft store-schedule__remove" aria-label="Quitar franja" onClick={() => setSchedules((current) => current.length > 1 ? current.filter((_, rowIndex) => rowIndex !== index) : current)} disabled={schedules.length === 1}>
                <Trash2 size={14} />
              </button>
              {scheduleRowError(row) ? <small className="store-schedule__hint">{scheduleRowError(row)}</small> : null}
            </div>
          ))}
        </div>
        <label className="form-field" style={{ marginTop: 10 }}>
          <span>Estado inicial</span>
          <select value={isActive ? "active" : "inactive"} onChange={(event) => setIsActive(event.target.value === "active")}>
            <option value="active">Activa</option>
            <option value="inactive">Inactiva</option>
          </select>
        </label>
        <label className="form-field">
          <span>Etiqueta</span>
          <select value={isNew ? "new" : "normal"} onChange={(event) => setIsNew(event.target.value === "new")}>
            <option value="new">Marcar como nueva</option>
            <option value="normal">Normal</option>
          </select>
        </label>
        <div className="staff-modal__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn--primary" disabled={saving || name.trim().length < 2 || address.trim().length < 5 || hasInvalidSchedule}>
            {saving ? "Guardando…" : "Crear sede"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function StoreSettingsModal({
  open,
  info,
  onClose,
  onSave,
}: {
  open: boolean;
  info: {
    name: string;
    address: string;
    city: string;
    phone: string;
    hours: string;
    deliveryFee?: number;
  };
  onClose: () => void;
  onSave: (info: {
    name: string;
    address: string;
    city: string;
    phone: string;
    hours: string;
    deliveryFee: number;
  }) => Promise<void>;
}) {
  const [name, setName] = useState(info.name);
  const [address, setAddress] = useState(info.address);
  const [city, setCity] = useState(info.city);
  const [phone, setPhone] = useState(info.phone);
  const [deliveryFee, setDeliveryFee] = useState(String(info.deliveryFee ?? 0));
  const [schedules, setSchedules] = useState(() => parseSchedule(info.hours));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(info.name);
    setAddress(info.address);
    setCity(info.city);
    setPhone(info.phone);
    setDeliveryFee(String(info.deliveryFee ?? 0));
    setSchedules(parseSchedule(info.hours));
  }, [open, info]);

  const updateSchedule = (
    index: number,
    patch: Partial<{ days: string; hours: string }>,
  ) => {
    setSchedules((current) =>
      current.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row,
      ),
    );
  };

  const scheduleRowError = (row: { days: string; hours: string }): string | null =>
    validateScheduleEntry(row.days || "Lunes a domingo", row.hours);

  const hasInvalidSchedule = schedules.some((row) => scheduleRowError(row) !== null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanSchedules = schedules
      .map((row) => ({ days: row.days.trim(), hours: row.hours.trim() }));
    const invalidRow = cleanSchedules.find(
      (row) => validateScheduleEntry(row.days || "Lunes a domingo", row.hours) !== null,
    );
    if (
      name.trim().length < 2 ||
      address.trim().length < 5 ||
      cleanSchedules.length === 0 ||
      invalidRow
    ) {
      return;
    }
    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        address: address.trim(),
        city: city.trim() || info.city,
        phone: phone.trim(),
        deliveryFee: Math.max(0, Math.round(Number(deliveryFee) || 0)),
        hours: cleanSchedules
          .map((row) => `${row.days || "Lunes a domingo"}||${row.hours}`)
          .join("\n"),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} className="staff-modal" label="Editar datos del local">
      <form onSubmit={submit}>
        <div className="staff-modal__head">
          <span className="confirm-modal__icon">
            <Store size={22} />
          </span>
          <h2>Datos del local</h2>
          <p>
            Nombre, dirección y horario que se muestran en la app y en los
            comprobantes.
          </p>
        </div>
        <label className="form-field">
          <span>Nombre del local</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="DomiTacos Zipaquirá"
            required
            minLength={2}
          />
        </label>
        <label className="form-field">
          <span>Dirección</span>
          <input
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            placeholder="Calle 4 # 6-12, Centro"
            required
            minLength={5}
          />
        </label>
        <div className="form-row">
          <label className="form-field">
            <span>Ciudad o zona</span>
            <input
              value={city}
              onChange={(event) => setCity(event.target.value)}
              placeholder="Zipaquirá, Cundinamarca"
            />
          </label>
          <label className="form-field">
            <span>Teléfono</span>
            <input
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="321 995 4827"
              inputMode="tel"
            />
          </label>
          <label className="form-field">
            <span>Costo de domicilio</span>
            <input
              value={deliveryFee}
              onChange={(event) =>
                setDeliveryFee(event.target.value.replace(/[^\d]/g, ""))
              }
              placeholder="6000"
              inputMode="numeric"
            />
          </label>
        </div>

        <div className="store-schedule">
          <div className="store-schedule__head">
            <span>Horarios de atención</span>
            <button
              type="button"
              className="store-schedule__add"
              onClick={() =>
                setSchedules((current) => [
                  ...current,
                  { days: "", hours: "" },
                ])
              }
            >
              <Plus size={13} /> Agregar franja
            </button>
          </div>
          {schedules.map((row, index) => (
            <div className="store-schedule__row" key={index}>
              <label className="form-field">
                <span>Días</span>
                <input
                  value={row.days}
                  onChange={(event) =>
                    updateSchedule(index, { days: event.target.value })
                  }
                  placeholder="Ej. Lunes a jueves"
                />
              </label>
              <label className="form-field">
                <span>Horario</span>
                <input
                  value={row.hours}
                  onChange={(event) =>
                    updateSchedule(index, { hours: event.target.value })
                  }
                  placeholder="Ej. 12:00 p.m. – 10:00 p.m."
                  required={index === 0}
                />
              </label>
              <button
                type="button"
                className="icon-button icon-button--soft store-schedule__remove"
                aria-label="Quitar franja"
                onClick={() =>
                  setSchedules((current) =>
                    current.length > 1
                      ? current.filter((_, rowIndex) => rowIndex !== index)
                      : current,
                  )
                }
                disabled={schedules.length === 1}
              >
                <Trash2 size={14} />
              </button>
              {scheduleRowError(row) ? (
                <small className="store-schedule__hint">{scheduleRowError(row)}</small>
              ) : null}
            </div>
          ))}
          <small className="store-schedule__hint">
            Puedes agregar varias franjas: por ejemplo, lunes a jueves y viernes
            a domingo con horarios diferentes.
          </small>
        </div>
        <div className="staff-modal__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="submit"
            className="btn btn--primary"
            disabled={
              saving ||
              name.trim().length < 2 ||
              address.trim().length < 5 ||
              hasInvalidSchedule
            }
          >
            {saving ? "Guardando…" : "Guardar cambios"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function StaffModal({
  open,
  member,
  onClose,
  onSave,
}: {
  open: boolean;
  member: StaffMember | null;
  onClose: () => void;
  onSave: (member: StaffMember) => Promise<void>;
}) {
  const { state, fetchStaffAccountProfiles } = useApp();
  const [name, setName] = useState(member?.name ?? "");
  const [role, setRole] = useState<StaffMember["role"]>(
    member?.role ?? "Mesero",
  );
  const [phone, setPhone] = useState(member?.phone ?? "");
  const [shift, setShift] = useState(
    member?.shift ?? "12:00 p.m. – 8:00 p.m.",
  );
  const [status, setStatus] = useState<StaffStatus>(
    member?.status ?? "active",
  );
  const [profileId, setProfileId] = useState(member?.profileId ?? "");
  const [branchId, setBranchId] = useState(
    member?.branchId ?? state.activeBranchId,
  );
  const [staffProfiles, setStaffProfiles] = useState<StaffAccountProfile[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setName(member?.name ?? "");
    setRole(member?.role ?? "Mesero");
    setPhone(member?.phone ?? "");
    setShift(member?.shift ?? "12:00 p.m. – 8:00 p.m.");
    setStatus(member?.status ?? "active");
    setProfileId(member?.profileId ?? "");
    setBranchId(member?.branchId ?? state.activeBranchId);
    setBusy(false);
    setError("");
  }, [open, member, state.activeBranchId]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setProfilesLoading(true);
    void fetchStaffAccountProfiles()
      .then((profiles) => {
        if (active) setStaffProfiles(profiles);
      })
      .catch(() => {
        if (active) setStaffProfiles([]);
      })
      .finally(() => {
        if (active) setProfilesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, fetchStaffAccountProfiles]);

  const appRole = appRoleForStaffRole(role);
  const assignedProfileIds = new Set(
    state.staff
      .filter((staffMember) => staffMember.id !== member?.id)
      .map((staffMember) => staffMember.profileId)
      .filter((id): id is string => Boolean(id)),
  );
  const linkedProfile =
    staffProfiles.find((profile) => profile.id === profileId) ?? null;
  const profileOptions = staffProfiles.filter(
    (profile) =>
      profile.role === appRole &&
      (!assignedProfileIds.has(profile.id) || profile.id === member?.profileId),
  );
  if (
    linkedProfile &&
    !profileOptions.some((profile) => profile.id === linkedProfile.id)
  ) {
    profileOptions.unshift(linkedProfile);
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || name.trim().length < 3) return;
    setBusy(true);
    setError("");
    try {
      await onSave({
        id: member?.id ?? `staff-${Date.now()}`,
        branchId,
        profileId: profileId || undefined,
        name: name.trim(),
        role,
        phone: phone.trim() || "300 000 0000",
        shift: shift.trim(),
        status,
        deliveries: member?.deliveries ?? 0,
        rating: member?.rating ?? 5,
      });
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "No se pudo guardar la ficha del equipo.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      className="staff-modal"
      label={member ? "Editar ficha del equipo" : "Agregar integrante del equipo"}
    >
      <form onSubmit={submit}>
        <div className="staff-modal__head">
          <span className="confirm-modal__icon">
            <Users size={22} />
          </span>
          <h2>{member ? "Editar ficha del equipo" : "Agregar al equipo"}</h2>
          <p>
            {member
              ? "Actualiza el horario, estado y cuenta vinculada. Para cambiar el rol de acceso, usa la administración de usuarios."
              : "Registra a la persona y su turno. Esta ficha no crea credenciales; vincula la cuenta de Supabase para habilitar el check-in automático del Mesero."}
          </p>
        </div>
        <label className="form-field">
          <span>Nombre completo</span>
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ej. Ana María Gómez" />
        </label>
        <div className="form-row">
          <label className="form-field">
            <span>Rol</span>
            <select
              value={role}
              disabled={Boolean(member)}
              onChange={(event) => {
                setRole(event.target.value as StaffMember["role"]);
                setProfileId("");
              }}
            >
              {["Administradora", "Taquero", "Cocina", "Mesero", "Domiciliario"].map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Teléfono</span>
            <input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="300 000 0000" inputMode="tel" />
          </label>
        </div>
        <label className="form-field">
          <span>Sucursal asignada</span>
          <select
            value={branchId}
            onChange={(event) => setBranchId(event.target.value)}
          >
            {(state.branches.length ? state.branches : seedBranches)
              .filter((branch) => branch.isActive)
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
          </select>
          <small>
            {role === "Domiciliario"
              ? "El domiciliario verá y recogerá los pedidos de esta sucursal al iniciar sesión."
              : "Es la sucursal que verá por defecto al iniciar sesión; puede cambiarla cuando quiera."}
          </small>
        </label>
        <label className="form-field">
          <span>Cuenta de acceso Supabase</span>
          <select
            value={profileId}
            onChange={(event) => setProfileId(event.target.value)}
            disabled={profilesLoading}
          >
            <option value="">
              {profilesLoading ? "Cargando cuentas…" : "Sin vincular"}
            </option>
            {profileOptions.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.fullName} · {profile.role}
              </option>
            ))}
          </select>
          <small>
            {role === "Mesero"
              ? "Vincular la cuenta permite activar el turno al iniciar sesión."
              : "Vincula la cuenta de Supabase que corresponde a esta ficha."}
          </small>
        </label>
        <label className="form-field">
          <span>Horario asignado</span>
          <input
            value={shift}
            onChange={(event) => setShift(event.target.value)}
            placeholder="12:00 p.m. – 8:00 p.m."
          />
        </label>
        {member && (
          <label className="form-field">
            <span>Estado del turno</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as StaffStatus)}
            >
              <option value="active">En turno</option>
              <option value="break">En descanso</option>
              <option value="off">Fuera de turno</option>
            </select>
          </label>
        )}
        <FormError message={error} className="auth-error" />
        <div className="staff-modal__actions">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={onClose}
            disabled={busy}
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="btn btn--primary"
            disabled={name.trim().length < 3 || busy}
          >
            {member ? <Pencil size={15} /> : <Plus size={15} />}
            {busy
              ? "Guardando…"
              : member
                ? "Guardar cambios"
                : "Agregar al equipo"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function TablesView({
  orders,
  onPay,
  onReopen,
}: {
  orders: Order[];
  onPay: (tableNumber: number, method: PaymentMethod) => void;
  onReopen: (tableNumber: number) => void;
}) {
  const groups = TABLES.map((table) => {
    const tableOrders = orders.filter(
      (order) =>
        order.serviceType === "dine_in" &&
        order.tableNumber === table.number &&
        !order.tableReleasedAt,
    );
    return {
      table,
      orders: tableOrders,
      bill: tablePaymentSummary(tableOrders),
    };
  }).filter((group) => group.orders.length > 0);

  const unpaid = groups.filter((group) => group.bill.dueTotal > 0);
  const paid = groups.filter((group) => group.bill.dueTotal === 0);
  const pendingAmount = unpaid.reduce((sum, group) => sum + group.bill.dueTotal, 0);
  const paidAmount = groups.reduce((sum, group) => sum + group.bill.paidTotal, 0);

  return (
    <div className="payments-view">
      <div className="payment-summary">
        <div>
          <span className="payment-summary__icon"><Users size={18} /></span>
          <span>
            <small>Mesas ocupadas</small>
            <strong>{groups.length}</strong>
          </span>
        </div>
        <div>
          <span className="payment-summary__icon payment-summary__icon--navy"><Wallet size={18} /></span>
          <span>
            <small>Por cobrar</small>
            <strong>{money(pendingAmount)}</strong>
          </span>
        </div>
        <div>
          <span className="payment-summary__icon payment-summary__icon--green"><Check size={18} /></span>
          <span>
            <small>Cobrado en mesas</small>
            <strong>{money(paidAmount)}</strong>
          </span>
        </div>
        <div>
          <span className="payment-summary__icon payment-summary__icon--gold"><Wallet size={18} /></span>
          <span>
            <small>Cuentas pagadas</small>
            <strong>{paid.length}</strong>
          </span>
        </div>
      </div>

      <section className="payments-section payments-section--due">
        <div className="payments-section__head">
          <div>
            <span className="eyebrow eyebrow--small">Caja pendiente</span>
            <h2>Cuentas por cobrar</h2>
          </div>
          <span className="payments-section__count">{unpaid.length} mesas</span>
        </div>
        {unpaid.length ? (
          <div className="payments-grid">
            {unpaid.map((group) => (
              <TableBillCard
                key={group.table.number}
                group={group}
                onPay={onPay}
              />
            ))}
          </div>
        ) : (
          <div className="payments-empty">
            <Check size={20} />
            <strong>No hay cuentas pendientes</strong>
            <span>Todas las mesas activas están pagadas.</span>
          </div>
        )}
      </section>

      <section className="payments-section payments-section--paid">
        <div className="payments-section__head">
          <div>
            <span className="eyebrow eyebrow--small">Caja cerrada</span>
            <h2>Cuentas pagadas</h2>
          </div>
          <span className="payments-section__count">{paid.length} mesas</span>
        </div>
        {paid.length ? (
          <div className="payments-grid">
            {paid.map((group) => (
              <TableBillCard
                key={group.table.number}
                group={group}
                onPay={onPay}
                onReopen={onReopen}
              />
            ))}
          </div>
        ) : (
          <div className="payments-empty">
            <Wallet size={20} />
            <strong>Aún no hay cuentas pagadas</strong>
            <span>Cuando cobres una mesa aparecerá en este apartado.</span>
          </div>
        )}
      </section>
    </div>
  );
}

function TableBillCard({
  group,
  onPay,
  onReopen,
}: {
  group: {
    table: (typeof TABLES)[number];
    orders: Order[];
    bill: ReturnType<typeof tablePaymentSummary>;
  };
  onPay: (tableNumber: number, method: PaymentMethod) => void;
  onReopen?: (tableNumber: number) => void;
}) {
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const paid = group.bill.allPaid;
  const partial = group.bill.partiallyPaid;

  return (
    <article className={`pay-table ${paid ? "is-paid" : "is-due"}`}>
      <div className="pay-table__head">
        <span className="pay-table__number">{group.table.number}</span>
        <div className="pay-table__title">
          <strong>Mesa {group.table.number}</strong>
          <small>
            {group.table.zone} · {group.orders.length}{" "}
            {group.orders.length === 1 ? "comanda" : "comandas"}
          </small>
        </div>
        <span className={`pay-table__status ${paid ? "is-paid" : ""}`}>
          {paid ? "Pagada" : partial ? "Pago parcial" : "Por cobrar"}
        </span>
      </div>

      <div className="pay-table__amounts">
        <div>
          <small>Total mesa</small>
          <strong>{money(group.bill.total)}</strong>
        </div>
        <div>
          <small>{paid ? "Cobrado" : "Por cobrar"}</small>
          <strong className={paid ? "is-paid" : "is-due"}>
            {money(paid ? group.bill.paidTotal : group.bill.dueTotal)}
          </strong>
        </div>
        {partial && (
          <div>
            <small>Pagado antes</small>
            <strong>{money(group.bill.paidTotal)}</strong>
          </div>
        )}
      </div>

      <div className="pay-table__orders">
        {group.orders.map((order) => (
          <div className="pay-order" key={order.id}>
            <span className="pay-order__code">{order.code}</span>
            <span className="pay-order__copy">
              <strong>{order.customerName}</strong>
              <small>{orderItemsCount(order)} ítems · {formatClock(order.createdAt)}</small>
            </span>
            <StatusBadge
              status={order.status}
              serviceType="dine_in"
              label={adminStatusLabel(order)}
            />
            <span className="pay-order__total">{money(order.total)}</span>
            <span className={`pay-order__paid ${order.paidAt ? "is-paid" : ""}`}>
              {order.paidAt ? <Check size={12} /> : <Wallet size={12} />}
              {order.paidAt ? "Pagada" : "Pendiente"}
            </span>
          </div>
        ))}
      </div>

      {!paid ? (
        <div className="pay-table__actions">
          <div className="pay-methods" role="group" aria-label="Método de pago">
            {PAYMENT_METHODS.map((option) => (
              <button
                key={option}
                type="button"
                className={method === option ? "is-active" : ""}
                onClick={() => setMethod(option)}
              >
                {option === "cash" ? <Banknote size={14} /> : <Smartphone size={14} />}
                {PAYMENT_LABELS[option]}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn--success btn--full"
            onClick={() => onPay(group.table.number, method)}
          >
            <Check size={15} />
            Marcar como pagada · {money(group.bill.dueTotal)}
          </button>
        </div>
      ) : (
        <div className="pay-table__done">
          <span>
            <Check size={14} />
            {PAYMENT_LABELS[group.bill.paidMethod ?? "cash"]}
            {group.bill.lastPaidAt ? ` · ${formatClock(group.bill.lastPaidAt)}` : ""}
          </span>
          {onReopen && (
            <button type="button" onClick={() => onReopen(group.table.number)}>
              Reabrir cuenta
            </button>
          )}
        </div>
      )}
    </article>
  );
}

function Overview({
  salesToday,
  salesWeek,
  salesMonth,
  pendingTotal,
  ordersCount,
  paidTodayCount,
  avgTicket,
  averageMinutes,
  activeOrders,
  completedOrders,
  onOrder,
  onShowOrders,
  onShowProducts,
}: {
  salesToday: number;
  salesWeek: number;
  salesMonth: number;
  pendingTotal: number;
  ordersCount: number;
  paidTodayCount: number;
  avgTicket: number;
  averageMinutes: number;
  activeOrders: Order[];
  completedOrders: Order[];
  onOrder: (order: Order) => void;
  onShowOrders: () => void;
  onShowProducts: () => void;
}) {
  const { state } = useApp();
  const [period, setPeriod] = useState<ChartPeriod>("today");
  const paidOrders = useMemo(
    () => state.orders.filter((order) => Boolean(order.paidAt)),
    [state.orders],
  );
  const chart = useMemo(() => buildPeriodChart(state.orders, period), [state.orders, period]);
  const todayChart = useMemo(() => buildPeriodChart(state.orders, "today"), [state.orders]);
  const todayGrowth = todayChart.growth;
  const todayPositive = todayGrowth === null || todayGrowth >= 0;
  const todayTrendLabel = formatGrowth(todayGrowth);
  const chartGrowthPositive = chart.growth === null || chart.growth >= 0;
  const popular = useMemo(() => {
    const map = new Map<string, { quantity: number; revenue: number; name: string; image: string }>();
    paidOrders.forEach((order) => {
      order.items.forEach((item) => {
        const current = map.get(item.productId) ?? {
          quantity: 0,
          revenue: 0,
          name: item.name,
          image: item.image,
        };
        current.quantity += item.quantity;
        current.revenue += item.price * item.quantity;
        map.set(item.productId, current);
      });
    });
    return Array.from(map.values()).sort((a, b) => b.quantity - a.quantity).slice(0, 5);
  }, [paidOrders]);

  const statusCounts = adminStatusOrder
    .filter((status) => status !== "delivered")
    .map((status) => ({
      status,
      count: state.orders.filter((order) => adminStatusKey(order) === status).length,
    }));

  const kitchenStaff = state.staff.find(
    (member) => member.role === "Taquero" || member.role === "Cocina",
  );

  return (
    <div className="admin-overview">
      <div className="kpi-grid">
        <KpiCard
          label="Ventas de hoy"
          value={money(todayChart.total)}
          trend={todayTrendLabel}
          positive={todayPositive}
          caption={`${paidTodayCount} ${paidTodayCount === 1 ? "cobro registrado" : "cobros registrados"} hoy`}
          icon={<Wallet size={19} />}
          data={todayChart.primary}
          tone="red"
        />
        <KpiCard
          label="Pedidos"
          value={String(ordersCount)}
          caption="Pedidos con pago registrado"
          icon={<ShoppingBag size={19} />}
          tone="orange"
        />
        <KpiCard
          label="Ticket promedio"
          value={money(avgTicket)}
          caption="Sobre pedidos cobrados"
          icon={<CircleDollarSign size={19} />}
          tone="green"
        />
        <KpiCard
          label="Tiempo promedio"
          value={averageMinutes > 0 ? `${averageMinutes} min` : "Sin datos"}
          caption="Pedidos completados hoy"
          icon={<Timer size={19} />}
          tone="blue"
        />
      </div>

      <div className="overview-grid">
        <section className="panel panel--chart">
          <div className="panel__head">
            <div>
              <span className="panel__eyebrow">Rendimiento</span>
              <h2>Ventas del negocio</h2>
            </div>
            <div className="segmented">
              {(["today", "week", "month"] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  className={period === item ? "is-active" : ""}
                  onClick={() => setPeriod(item)}
                >
                  {item === "today" ? "Hoy" : item === "week" ? "Semana" : "Mes"}
                </button>
              ))}
            </div>
          </div>
          <div className="chart-summary">
            <div>
              <strong>{money(chart.total)}</strong>
              <span className={`trend ${chartGrowthPositive ? "trend--positive" : "trend--negative"}`}>
                {chartGrowthPositive ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                {formatGrowth(chart.growth)}
              </span>
            </div>
            <span>
              <i className="legend-dot legend-dot--primary" /> Pagos registrados
            </span>
          </div>
          <SalesChart chart={chart} period={period} />
          <div className="chart-footer">
            <span>
              <Clock3 size={13} /> Actualizado {formatClock(Date.now())}
            </span>
            <span>Por cobrar: <strong>{money(pendingTotal)}</strong></span>
          </div>
        </section>

        <section className="panel popular-panel">
          <div className="panel__head">
            <div>
              <span className="panel__eyebrow">Lo que más sale</span>
              <h2>Productos populares</h2>
            </div>
            <button type="button" className="panel__link" onClick={onShowProducts}>
              Ver menú <ChevronRight size={14} />
            </button>
          </div>
          <div className="popular-list">
            {popular.map((product, index) => {
              const top = popular[0]?.quantity || 1;
              return (
                <div className="popular-item" key={product.name}>
                  <span className="popular-item__rank">{String(index + 1).padStart(2, "0")}</span>
                  <img src={product.image} alt="" />
                  <div className="popular-item__copy">
                    <strong>{product.name}</strong>
                    <div className="popular-item__bar">
                      <span style={{ width: `${(product.quantity / top) * 100}%` }} />
                    </div>
                    <small>{product.quantity} vendidos</small>
                  </div>
                  <strong className="popular-item__revenue">{compactMoney(product.revenue)}</strong>
                </div>
              );
            })}
          </div>
          <div className="popular-panel__foot">
            <span>
              <Flame size={14} /> Top 5 de ventas
            </span>
            <span>{popular.reduce((sum, item) => sum + item.quantity, 0)} unidades</span>
          </div>
        </section>
      </div>

      <div className="overview-grid overview-grid--bottom">
        <section className="panel recent-panel">
          <div className="panel__head">
            <div>
              <span className="panel__eyebrow">En vivo</span>
              <h2>Últimos pedidos</h2>
            </div>
            <button type="button" className="panel__link" onClick={onShowOrders}>
              Ver todos <ChevronRight size={14} />
            </button>
          </div>
          <div className="recent-table">
            <div className="recent-table__head">
              <span>Pedido</span>
              <span>Cliente</span>
              <span>Hora</span>
              <span>Total</span>
              <span>Estado</span>
              <span />
            </div>
            {state.orders.slice(0, 6).map((order) => (
              <button
                type="button"
                className="recent-row"
                key={order.id}
                onClick={() => onOrder(order)}
              >
                <span className="recent-row__code">{order.code}</span>
                <span className="recent-row__client">
                  <Avatar name={order.customerName} size="sm" tone="warm" />
                  <span>
                    <strong>{order.customerName}</strong>
                    <small>{orderItemsCount(order)} ítems</small>
                  </span>
                </span>
                <span>{formatClock(order.createdAt)}</span>
                <span className="recent-row__total">{money(order.total)}</span>
                <StatusBadge status={order.status} label={adminStatusLabel(order)} />
                <ChevronRight size={15} />
              </button>
            ))}
          </div>
        </section>

        <section className="panel live-panel">
          <div className="panel__head">
            <div>
              <span className="panel__eyebrow">Cocina y entrega</span>
              <h2>Estado de la operación</h2>
            </div>
            <span className="live-pill">
              <span className="live-dot" /> En vivo
            </span>
          </div>
          <div className="live-stats">
            {statusCounts.map((item) => (
              <button type="button" key={item.status} onClick={onShowOrders}>
                <span className={`live-stat__dot live-stat__dot--${item.status}`} />
                <strong>{item.count}</strong>
                <small>
                  {item.status === "preparing" && "En preparación"}
                  {item.status === "ready" && "Preparados"}
                  {item.status === "on_the_way" && "En camino"}
                </small>
              </button>
            ))}
          </div>
          <div className="live-progress">
            <div>
              <span>Pedidos completados hoy</span>
              <strong>
                {completedOrders.length}/{state.orders.length}
              </strong>
            </div>
            <div className="live-progress__bar">
              <span style={{ width: `${(completedOrders.length / Math.max(1, state.orders.length)) * 100}%` }} />
            </div>
          </div>
          <div className="live-kitchen">
            <span className="live-kitchen__icon">
              <ChefHat size={20} />
            </span>
            <div>
              <small>Taquero en turno</small>
              <strong>{kitchenStaff?.name ?? "Sin taquero en turno"}</strong>
            </div>
            <span className={`live-kitchen__status ${kitchenStaff?.status === "active" ? "" : "is-off"}`}>
              <span className="live-dot" />
              {kitchenStaff?.status === "active"
                ? "Activo"
                : kitchenStaff?.status === "break"
                  ? "En descanso"
                  : "Fuera de turno"}
            </span>
          </div>
          <div className="live-actions">
            <button type="button" className="btn btn--outline btn--sm" onClick={onShowOrders}>
              <ClipboardList size={14} />
              Ver pedidos activos
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  trend,
  positive,
  caption,
  icon,
  data,
  tone,
}: {
  label: string;
  value: string;
  trend?: string;
  positive?: boolean;
  caption: string;
  icon: ReactNode;
  data?: number[];
  tone: "red" | "orange" | "green" | "blue";
}) {
  return (
    <div className={`kpi-card kpi-card--${tone}`}>
      <div className="kpi-card__head">
        <span className="kpi-card__icon">{icon}</span>
        {trend ? (
          <span
            className={`trend ${positive ? "trend--positive" : "trend--negative"}`}
          >
            {positive ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
            {trend}
          </span>
        ) : null}
      </div>
      <span className="kpi-card__label">{label}</span>
      <div className="kpi-card__value-row">
        <strong>{value}</strong>
        {data && data.length > 1 ? <Sparkline data={data} tone={tone} /> : null}
      </div>
      <small className="kpi-card__caption">{caption}</small>
    </div>
  );
}

function Sparkline({ data, tone }: { data: number[]; tone: string }) {
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const points = data
    .map((value, index) => {
      const x = (index / (data.length - 1)) * 78;
      const y = 28 - ((value - min) / range) * 24;
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <svg className={`sparkline sparkline--${tone}`} viewBox="0 0 78 32" aria-hidden="true">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SalesChart({ period, chart }: { period: ChartPeriod; chart: ChartData }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  useEffect(() => setActiveIndex(null), [period]);
  const width = 760;
  const height = 250;
  const padX = 20;
  const padY = 24;
  const all = [...chart.primary, ...chart.secondary];
  const rawMax = Math.max(...all, 0);
  const max = rawMax > 0 ? rawMax * 1.12 : 1000;
  const toPoint = (value: number, index: number, length: number) => {
    const x = padX + (index / (length - 1)) * (width - padX * 2);
    const y = height - padY - (value / max) * (height - padY * 2);
    return [x, y] as const;
  };
  const primaryPoints = chart.primary.map((value, index) =>
    toPoint(value, index, chart.primary.length),
  );
  const secondaryPoints = chart.secondary.map((value, index) =>
    toPoint(value, index, chart.secondary.length),
  );
  const makeSmooth = (points: ReadonlyArray<readonly [number, number]>) => {
    if (!points.length) return "";
    return points.reduce((path, point, index) => {
      if (index === 0) return `M ${point[0]} ${point[1]}`;
      const previous = points[index - 1];
      const controlX = (previous[0] + point[0]) / 2;
      return `${path} C ${controlX} ${previous[1]}, ${controlX} ${point[1]}, ${point[0]} ${point[1]}`;
    }, "");
  };
  const primaryLine = makeSmooth(primaryPoints);
  const area = `${primaryLine} L ${primaryPoints[primaryPoints.length - 1][0]} ${height - padY} L ${primaryPoints[0][0]} ${height - padY} Z`;
  const gridLines = [0.2, 0.4, 0.6, 0.8];
  const tooltipWidth = 164;
  const tooltipHeight = 58;
  const activePoint =
    activeIndex === null ? null : primaryPoints[activeIndex];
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
    <div className="sales-chart">
      <div className="sales-chart__y">
        {[100, 75, 50, 25, 0].map((value) => (
          <span key={value}>{compactMoney((max * value) / 100)}</span>
        ))}
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label={`Gráfico de ventas ${period}`}>
        <defs>
          <linearGradient id={`area-${period}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2F5D7C" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#2F5D7C" stopOpacity="0" />
          </linearGradient>
        </defs>
        {gridLines.map((line) => {
          const y = padY + line * (height - padY * 2);
          return (
            <line
              key={line}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="rgba(30,20,16,0.075)"
              strokeDasharray="3 5"
            />
          );
        })}
        <path d={area} fill={`url(#area-${period})`} />
        <path
          d={makeSmooth(secondaryPoints)}
          fill="none"
          stroke="rgba(30,20,16,0.22)"
          strokeWidth="2"
          strokeDasharray="5 6"
          strokeLinecap="round"
        />
        <path
          d={primaryLine}
          fill="none"
          stroke="#2F5D7C"
          strokeWidth="3"
          strokeLinecap="round"
        />
        {primaryPoints.map(([x, y], index) => (
          <circle
            key={index}
            cx={x}
            cy={y}
            r={index === primaryPoints.length - 1 ? 4.5 : 2.5}
            fill={index === primaryPoints.length - 1 ? "#2F5D7C" : "#fff8ef"}
            stroke="#2F5D7C"
            strokeWidth={index === primaryPoints.length - 1 ? 3 : 2}
            className={index === primaryPoints.length - 1 ? "chart-point chart-point--last" : "chart-point"}
          />
        ))}
        {chart.labels.map((label, index) => {
          const [x, y] = primaryPoints[index];
          const targetWidth = Math.max(
            28,
            ((width - padX * 2) / chart.labels.length) * 0.72,
          );
          return (
            <rect
              key={`hover-${label}-${index}`}
              className="chart-hover-target"
              x={x - targetWidth / 2}
              y={padY}
              width={targetWidth}
              height={height - padY * 2}
              role="button"
              tabIndex={0}
              aria-label={`${label}: período actual ${money(chart.primary[index])}, período anterior ${money(chart.secondary[index])}`}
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
            className="sales-chart__tooltip"
            transform={`translate(${tooltipX} ${tooltipY})`}
            aria-hidden="true"
            pointerEvents="none"
          >
            <rect width={tooltipWidth} height={tooltipHeight} rx="8" />
            <text x="11" y="17" className="sales-chart__tooltip-label">
              {chart.labels[activeIndex]}
            </text>
            <text x="11" y="34">
              Actual · {money(chart.primary[activeIndex])}
            </text>
            <text x="11" y="49">
              Anterior · {money(chart.secondary[activeIndex])}
            </text>
          </g>
        )}
      </svg>
      <div className="sales-chart__x">
        {chart.labels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
    </div>
  );
}

function OrdersView({
  orders,
  onOrder,
  onShowProducts,
}: {
  orders: Order[];
  onOrder: (order: Order) => void;
  onShowProducts: () => void;
}) {
  const [filter, setFilter] = useState<"all" | "active" | "completed">("all");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<AdminStatusKey | "all">("all");
  const [showFilters, setShowFilters] = useState(false);

  const filtered = orders.filter((order) => {
    const groupMatch =
      filter === "all" ||
      (filter === "active" && order.status !== "delivered") ||
      (filter === "completed" && order.status === "delivered");
    const statusMatch =
      statusFilter === "all" || adminStatusKey(order) === statusFilter;
    const queryMatch =
      !query.trim() ||
      `${order.code} ${order.customerName} ${orderLocation(order)} ${order.tableNumber ?? ""}`
        .toLowerCase()
        .includes(query.trim().toLowerCase());
    return groupMatch && statusMatch && queryMatch;
  });

  const active = orders.filter((order) => order.status !== "delivered");
  const completed = orders.filter((order) => order.status === "delivered");

  return (
    <div className="orders-view">
      <div className="orders-toolbar">
        <div className="orders-tabs">
          <button
            type="button"
            className={filter === "all" ? "is-active" : ""}
            onClick={() => setFilter("all")}
          >
            Todos <span>{orders.length}</span>
          </button>
          <button
            type="button"
            className={filter === "active" ? "is-active" : ""}
            onClick={() => setFilter("active")}
          >
            Activos <span>{active.length}</span>
          </button>
          <button
            type="button"
            className={filter === "completed" ? "is-active" : ""}
            onClick={() => setFilter("completed")}
          >
            Completados <span>{completed.length}</span>
          </button>
        </div>
        <div className="orders-tools">
          <label className="table-search">
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar pedido o cliente..."
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Limpiar búsqueda">
                <X size={13} />
              </button>
            )}
          </label>
          <div className="filter-wrap">
            <button
              type="button"
              className={`btn btn--outline btn--sm ${showFilters ? "is-active" : ""}`}
              onClick={() => setShowFilters((value) => !value)}
            >
              <SlidersHorizontal size={15} />
              Filtrar
              {statusFilter !== "all" && <span className="filter-count">1</span>}
            </button>
            {showFilters && (
              <div className="filter-popover">
                <span>Estado del pedido</span>
                <button
                  type="button"
                  className={statusFilter === "all" ? "is-active" : ""}
                  onClick={() => setStatusFilter("all")}
                >
                  Todos los estados
                  {statusFilter === "all" && <Check size={13} />}
                </button>
                {adminStatusOrder.map((status) => (
                  <button
                    type="button"
                    key={status}
                    className={statusFilter === status ? "is-active" : ""}
                    onClick={() => setStatusFilter(status)}
                  >
                    {status === "preparing" && "En preparación"}
                    {status === "ready" && "Preparado"}
                    {status === "on_the_way" && "En camino"}
                    {status === "delivered" && "Entregado"}
                    {statusFilter === status && <Check size={13} />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button type="button" className="icon-button icon-button--soft" onClick={onShowProducts} aria-label="Ir a productos">
            <UtensilsCrossed size={17} />
          </button>
        </div>
      </div>

      <div className="orders-table-card">
        <div className="orders-table__head">
          <span>Pedido</span>
          <span>Cliente</span>
          <span>Dirección</span>
          <span>Hora</span>
          <span>Ítems</span>
          <span>Total</span>
          <span>Estado</span>
          <span />
        </div>
        {filtered.map((order) => (
          <button
            type="button"
            className="order-row"
            key={order.id}
            onClick={() => onOrder(order)}
          >
            <span className="order-row__code">
              <strong>{order.code}</strong>
              {order.status !== "delivered" && <i className="live-dot" />}
            </span>
            <span className="order-row__client">
              <Avatar name={order.customerName} size="sm" />
              <span>
                <strong>{order.customerName}</strong>
                <small>{order.phone}</small>
              </span>
            </span>
            <span className="order-row__address">
              {order.serviceType === "dine_in" ? <UtensilsCrossed size={13} /> : <MapPin size={13} />}
              {orderLocation(order)}
            </span>
            <span>{formatClock(order.createdAt)}</span>
            <span>{orderItemsCount(order)}</span>
            <span className="order-row__total">{money(order.total)}</span>
            <StatusBadge
              status={order.status}
              serviceType={order.serviceType}
              label={adminStatusLabel(order)}
            />
            <span className="order-row__arrow">
              <ChevronRight size={16} />
            </span>
          </button>
        ))}
        {filtered.length === 0 && (
          <div className="table-empty">
            <Search size={22} />
            <strong>No encontramos pedidos</strong>
            <span>Prueba con otro filtro o término de búsqueda.</span>
          </div>
        )}
      </div>
      <div className="orders-footer">
        <span>Mostrando {filtered.length} de {orders.length} pedidos</span>
        <span>
          <span className="live-dot" /> Actualización en tiempo real
        </span>
      </div>
    </div>
  );
}

function ProductsView({
  products,
  onEdit,
  onDelete,
  onDuplicate,
  onToggle,
}: {
  products: Product[];
  onEdit: (product: Product) => void;
  onDelete: (product: Product) => void;
  onDuplicate: (product: Product) => void;
  onToggle: (product: Product) => void;
}) {
  const [category, setCategory] = useState<Category | "Todos">("Todos");
  const [query, setQuery] = useState("");
  const filtered = products.filter((product) => {
    const categoryMatch = category === "Todos" || product.category === category;
    const queryMatch =
      !query.trim() ||
      product.name.toLowerCase().includes(query.trim().toLowerCase());
    return categoryMatch && queryMatch;
  });

  return (
    <div className="products-view">
      <div className="products-summary">
        <div>
          <span className="products-summary__icon">
            <UtensilsCrossed size={19} />
          </span>
          <span>
            <small>Productos activos</small>
            <strong>{products.filter((product) => product.available).length}</strong>
          </span>
        </div>
        <div>
          <span className="products-summary__icon products-summary__icon--orange">
            <Package size={19} />
          </span>
          <span>
            <small>Agotados</small>
            <strong>{products.filter((product) => !product.available).length}</strong>
          </span>
        </div>
        <div>
          <span className="products-summary__icon products-summary__icon--green">
            <Flame size={19} />
          </span>
          <span>
            <small>Destacados</small>
            <strong>{products.filter((product) => product.popular).length}</strong>
          </span>
        </div>
      </div>

      <div className="products-toolbar">
        <div className="products-filters">
          <button
            type="button"
            className={`category-pill category-pill--sm ${category === "Todos" ? "is-active" : ""}`}
            onClick={() => setCategory("Todos")}
          >
            Todos
          </button>
          {categories.map((item) => (
            <button
              type="button"
              key={item}
              className={`category-pill category-pill--sm ${category === item ? "is-active" : ""}`}
              onClick={() => setCategory(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <label className="table-search">
          <Search size={15} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar producto..."
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Limpiar búsqueda">
              <X size={13} />
            </button>
          )}
        </label>
      </div>

      <div className="products-table-card">
        <div className="products-table__head">
          <span>Producto</span>
          <span>Categoría</span>
          <span>Precio</span>
          <span>Preparación</span>
          <span>Disponible</span>
          <span>Acciones</span>
        </div>
        {filtered.map((product) => (
          <div className="product-row" key={product.id}>
            <div className="product-row__product">
              <img src={product.image} alt="" />
              <span>
                <strong>
                  {product.name}
                  {product.popular && <Flame size={12} className="product-row__popular" />}
                </strong>
                <small>
                  {product.isShared === false
                    ? `Solo esta sede${product.badge ? ` · ${product.badge}` : ""}`
                    : product.badge || (product.spicy ? "Con picante" : "Suave")}
                </small>
              </span>
            </div>
            <span className="product-row__category">{product.category}</span>
            <strong className="product-row__price">{money(product.price)}</strong>
            <span className="product-row__prep">
              <Clock3 size={13} /> {product.prepTime}
            </span>
            <label className="switch">
              <input
                type="checkbox"
                checked={product.available}
                onChange={() => onToggle(product)}
                aria-label={`Disponibilidad de ${product.name}`}
              />
              <span className="switch__track">
                <span className="switch__thumb" />
              </span>
            </label>
            <div className="product-row__actions">
              <button type="button" className="icon-button icon-button--soft" onClick={() => onEdit(product)} aria-label={`Editar ${product.name}`}>
                <Pencil size={15} />
              </button>
              <button type="button" className="icon-button icon-button--soft" onClick={() => onDuplicate(product)} aria-label={`Duplicar ${product.name}`}>
                <Copy size={15} />
              </button>
              <button type="button" className="icon-button icon-button--soft icon-button--danger" onClick={() => onDelete(product)} aria-label={`Eliminar ${product.name}`}>
                <Trash2 size={15} />
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="orders-footer">
        <span>{filtered.length} productos en esta vista</span>
        <span>Los productos compartidos se sincronizan en todas las sedes.</span>
      </div>
    </div>
  );
}

function AdminMobileNav({
  view,
  onChange,
  ordersCount,
}: {
  view: AdminView;
  onChange: (view: AdminView) => void;
  ordersCount: number;
}) {
  return (
    <nav className="admin-mobile-nav" aria-label="Navegación administrador">
      {navItems.map((item) => (
        <button
          key={item.id}
          type="button"
          className={view === item.id ? "is-active" : ""}
          onClick={() => onChange(item.id)}
        >
          <span className="admin-mobile-nav__icon">
            {item.icon}
            {item.id === "orders" && ordersCount > 0 && <i>{ordersCount}</i>}
          </span>
          <span>{item.short}</span>
        </button>
      ))}
    </nav>
  );
}

function AdminTrackingModal({
  order,
  onClose,
}: {
  order: Order | null;
  onClose: () => void;
}) {
  if (!order) return null;

  const currentStep = adminStatusStep(order);
  const steps = [
    { label: "En preparación", icon: <ChefHat size={17} /> },
    { label: "Preparado", icon: <Check size={17} /> },
    { label: "En camino", icon: <Bike size={17} /> },
    {
      label: order.serviceType === "dine_in" ? "Servido" : "Entregado",
      icon: <Check size={17} />,
    },
  ];

  return (
    <Modal
      open
      onClose={onClose}
      position="right"
      className="admin-tracking-modal"
      label={`Seguimiento del pedido ${order.code}`}
    >
      <div className="order-drawer__head">
        <div>
          <span className="eyebrow eyebrow--small">Seguimiento</span>
          <h2>{order.code}</h2>
          <span>{order.customerName}</span>
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          aria-label="Cerrar seguimiento"
        >
          <X size={19} />
        </button>
      </div>

      <div className="admin-tracking-modal__summary">
        <StatusBadge
          status={order.status}
          serviceType={order.serviceType}
          label={adminStatusLabel(order)}
        />
        <strong>{money(order.total)}</strong>
      </div>

      <ol className="admin-tracking-modal__steps">
        {steps.map((step, index) => (
          <li
            key={step.label}
            className={index <= currentStep ? "is-done" : ""}
          >
            <span>{step.icon}</span>
            <strong>{step.label}</strong>
          </li>
        ))}
      </ol>

      <div className="admin-tracking-modal__details">
        <span>Cliente</span>
        <strong>{order.customerName}</strong>
        <span>{order.serviceType === "dine_in" ? "Mesa" : "Dirección"}</span>
        <strong>
          {order.serviceType === "dine_in"
            ? `${order.tableNumber} · ${order.tableZone}`
            : order.address}
        </strong>
      </div>

      <button type="button" className="btn btn--outline btn--full" onClick={onClose}>
        Volver al pedido
      </button>
    </Modal>
  );
}

function OrderDetailDrawer({
  order,
  onClose,
  productImage,
  onPay,
  onWhatsAppConfirm,
  onTrack,
}: {
  order: Order | null;
  onClose: () => void;
  productImage: (id: string) => string;
  onPay: (order: Order, method: PaymentMethod) => void;
  onWhatsAppConfirm: (orderId: string) => Promise<void>;
  onTrack: (order: Order) => void;
}) {
  const {
    storeInfo,
    state,
    staffSession,
    canConfirmOrderWhatsApp,
    updateOrderStatus,
  } = useApp();
  const { notify } = useToast();
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [confirmingWhatsApp, setConfirmingWhatsApp] = useState(false);
  const [markingReady, setMarkingReady] = useState(false);

  useEffect(() => {
    if (order) setMethod(order.paymentMethod);
  }, [order?.id]);

  if (!order) return null;
  const progress = adminStatusStep(order);
  const dineIn = order.serviceType === "dine_in";
  const awaitingWhatsApp = needsWhatsappConfirmationBeforeKitchen(order);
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
      notify("Validación de WhatsApp registrada", "success");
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
  const markAsReady = async () => {
    if (markingReady || awaitingWhatsApp) return;
    setMarkingReady(true);
    try {
      const ok = await updateOrderStatus(order.id, "ready");
      notify(
        ok
          ? `Pedido ${order.code} marcado como listo`
          : "No se pudo marcar el pedido como listo. Inténtalo de nuevo.",
        ok ? "success" : "error",
      );
    } finally {
      setMarkingReady(false);
    }
  };
  return (
    <Modal
      open={Boolean(order)}
      onClose={onClose}
      position="right"
      className="order-drawer"
      label="Cerrar detalles del pedido"
    >
      <div className="order-drawer__head">
        <div>
          <span className="eyebrow eyebrow--small">Detalle del pedido</span>
          <h2>{order.code}</h2>
          <span>{formatClock(order.createdAt)} · {timeAgo(order.createdAt)}</span>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar">
          <X size={19} />
        </button>
      </div>

      <div className="order-drawer__status">
        <div>
          <StatusBadge
            status={order.status}
            serviceType={order.serviceType}
            label={adminStatusLabel(order)}
          />
          <span>
            {!whatsappConfirmed
              ? "WhatsApp pendiente de validar"
              : order.status === "delivered"
              ? dineIn
                ? "Pedido servido en mesa"
                : "Pedido completado"
              : `${dineIn ? "Servicio en mesa" : "Entrega"} · ${orderEta(order)}`}
          </span>
        </div>
        <div className="order-drawer__progress">
          {[0, 1, 2, 3].map((step) => (
            <span key={step} className={step <= progress ? "is-done" : ""} />
          ))}
        </div>
        <div className="order-status-auto">
          <Info size={14} />
          <span>
            Desde aquí solo puedes marcar un pedido como listo. El resto de
            estados los actualizan cocina, mesero y domicilios.
          </span>
        </div>
        {order.status === "pending" && (
          <div className="admin-order-ready">
            <button
              type="button"
              className="btn btn--primary btn--full"
              onClick={() => void markAsReady()}
              disabled={markingReady || awaitingWhatsApp}
              aria-busy={markingReady}
            >
              <Check size={15} />
              {markingReady ? "Marcando…" : "Marcar como listo"}
            </button>
            {awaitingWhatsApp && (
              <small>Valida el WhatsApp antes de marcarlo como listo.</small>
            )}
          </div>
        )}
      </div>

      {dineIn && (
        <div className="table-highlight">
          <span className="table-highlight__number">{order.tableNumber}</span>
          <span>
            <small>Servir en</small>
            <strong>Mesa {order.tableNumber} · {order.tableZone}</strong>
          </span>
          <span className="table-highlight__tag">
            <UtensilsCrossed size={12} /> En local
          </span>
        </div>
      )}

      <div className="drawer-section">
        <span className="drawer-label">{dineIn ? "Cliente y mesa" : "Cliente y entrega"}</span>
        <div className="customer-block">
          <Avatar name={order.customerName} />
          <div>
            <strong>{order.customerName}</strong>
            <small>{order.phone}</small>
          </div>
          <a href={`tel:${order.phone}`} className="icon-button icon-button--soft" aria-label="Llamar cliente">
            <Phone size={15} />
          </a>
        </div>
        <div className="address-block">
          {dineIn ? <UtensilsCrossed size={16} /> : <MapPin size={16} />}
          <span>
            <strong>{orderLocation(order)}</strong>
            <small>{order.addressNotes || (dineIn ? "Servicio en mesa · Local físico" : "Sin indicaciones adicionales")}</small>
          </span>
        </div>
        {order.paymentNotes && (
          <div className="address-block">
            <MessageCircle size={16} />
            <span>
              <strong>Notas del cliente</strong>
              <small>{order.paymentNotes}</small>
            </span>
          </div>
        )}
      </div>

      <div className="drawer-section drawer-section--whatsapp">
        <span className="drawer-label">Validación del pedido</span>
        <div className={`order-whatsapp ${whatsappConfirmed ? "is-confirmed" : "is-pending"}`}>
          <span className="order-whatsapp__icon">
            <MessageCircle size={16} />
          </span>
          <span className="order-whatsapp__copy">
            <strong>
              {order.whatsappConfirmedAt
                ? "Confirmado por WhatsApp"
                : "Sin verificar · riesgo de fraude"}
            </strong>
            <small>
              {order.whatsappConfirmedAt
                ? `Confirmación registrada ${formatClock(order.whatsappConfirmedAt)}`
                : "Solicita al cliente validar el pedido por WhatsApp antes de prepararlo o despacharlo."}
            </small>
          </span>
          {!whatsappConfirmed && (
            <span className="order-whatsapp__actions">
              {customerWhatsAppNumber(order.phone) && (
                <a
                  href={buildCustomerOrderWhatsAppLink(order)}
                  target="_blank"
                  rel="noreferrer"
                  className="order-whatsapp__link"
                >
                  Solicitar
                  <ArrowUpRight size={13} />
                </a>
              )}
              <button
                type="button"
                className="order-whatsapp__confirm"
                onClick={() => onWhatsAppConfirm(order.id)}
              >
                Marcar verificado
              </button>
            </span>
          )}
        </div>
      </div>

      <div className="drawer-section">
        <span className="drawer-label">Productos · {orderItemsCount(order)} ítems</span>
        <div className="drawer-items">
          {order.items.map((item) => (
            <div className="drawer-item" key={`${item.productId}-${item.notes}`}>
              <img src={productImage(item.productId) || item.image} alt="" />
              <div>
                <strong><span>{item.quantity}×</span> {item.name}</strong>
                {item.notes && <small>{item.notes}</small>}
              </div>
              <span>{money(item.price * item.quantity)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="drawer-totals">
        <div><span>Subtotal</span><span>{money(order.subtotal)}</span></div>
        <div>
          <span>{dineIn ? "Servicio en mesa" : "Domicilio"}</span>
          <span>{dineIn ? "Incluido" : money(order.deliveryFee)}</span>
        </div>
        {order.tip ? (
          <div>
            <span>Propina</span>
            <span>{money(order.tip)}</span>
          </div>
        ) : null}
        <div><span>Total</span><strong>{money(order.total)}</strong></div>
      </div>

      <div className="drawer-meta">
        <div>
          <CreditCard size={15} />
          <span>
            <small>Método de pago</small>
            <strong>
              {PAYMENT_LABELS[order.paymentMethod]}
              {order.paidAt ? " · Pagado" : " · Pago al recibir"}
            </strong>
          </span>
        </div>
        <div>
          {dineIn ? <UtensilsCrossed size={15} /> : <Bike size={15} />}
          <span>
            <small>{dineIn ? "Mesero" : "Domiciliario"}</small>
            <strong>
              {dineIn
                ? order.waiter || "Asignación pendiente"
                : order.courier || "Asignación pendiente"}
            </strong>
          </span>
        </div>
      </div>

      <div className="drawer-section">
        <span className="drawer-label">Cobro del pedido</span>
        {order.paidAt ? (
          <div className="order-payment order-payment--paid">
            <span className="order-payment__state">
              <Check size={14} />
              Pagada
            </span>
            <span className="order-payment__detail">
              {PAYMENT_LABELS[order.paymentMethod]} · {formatClock(order.paidAt)}
            </span>
          </div>
        ) : (
          <div className="order-payment">
            <div className="pay-methods" role="group" aria-label="Método de pago">
              {PAYMENT_METHODS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={method === option ? "is-active" : ""}
                  onClick={() => setMethod(option)}
                >
                  {option === "cash" ? <Banknote size={14} /> : <Smartphone size={14} />}
                  {PAYMENT_LABELS[option]}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn--success btn--full"
              onClick={() => onPay(order, method)}
            >
              <Check size={15} />
              Marcar como pagada · {money(order.total)}
            </button>
          </div>
        )}
      </div>

      <div className="order-drawer__actions">
        <button
          type="button"
          className="btn btn--outline"
          onClick={() => {
            // Carga diferida: el generador de PDF no pesa en la carga inicial.
            void import("../lib/pdf")
              .then(({ downloadOrderPdf }) => {
                downloadOrderPdf(order, storeInfo);
              })
              .catch(() => {
                notify("No se pudo generar el PDF. Inténtalo de nuevo.", "error");
              });
          }}
          title="Genera el PDF. La impresión se hace después desde el archivo."
        >
          <Printer size={15} />
          Generar PDF
        </button>
        {whatsappConfirmed && (
          <button type="button" className="btn btn--primary" onClick={() => onTrack(order)}>
            <ExternalLink size={15} />
            Ver seguimiento
          </button>
        )}
      </div>
    </Modal>
  );
}

const imageOptions = [
  "images/alambre.jpg",
  "images/pexels-37331926.jpg",
  "images/cochinita.jpg",
  "images/pexels-8448332.jpg",
  "images/pexels-5458335.jpg",
  "images/campechano.jpg",
  "images/nachos.jpg",
  "images/burritos.jpg",
  "images/quesadillas.jpg",
  "images/gringas.jpg",
  "images/sopes.jpg",
];

function emptyProduct(): Product {
  return {
    id: `product-${Date.now()}`,
    name: "",
    description: "",
    price: DEFAULT_NEW_PRODUCT_PRICE,
    category: "Tacos",
    image: imageOptions[0],
    spicy: 0,
    available: true,
    popular: false,
    prepTime: "8 min",
    isShared: true,
  };
}

function initialProductGallery(product: Product | null): ProductImage[] {
  if (product) {
    const gallery = productGallery(product);
    if (gallery.length > 0) return gallery;
  }
  return [{ id: newProductImageId(), url: imageOptions[0] }];
}

function uploadedProductImage(url: string): ProductImage {
  return {
    id: newProductImageId(),
    url,
    storagePath: productImageStoragePath(url) ?? undefined,
  };
}

function ProductEditor({
  open,
  product,
  onClose,
  onSave,
}: {
  open: boolean;
  product: Product | null;
  onClose: () => void;
  onSave: (product: Product) => void;
}) {
  const { uploadProductImage } = useApp();
  const [form, setForm] = useState<Product>(product ?? emptyProduct());
  const [gallery, setGallery] = useState<ProductImage[]>(() =>
    initialProductGallery(product),
  );
  const [priceInput, setPriceInput] = useState(
    String(product?.price ?? emptyProduct().price),
  );
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const addInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceIndexRef = useRef<number | null>(null);
  const uploadRequestId = useRef(0);

  // Reset the form whenever a different product is opened.
  useEffect(() => {
    uploadRequestId.current += 1;
    replaceIndexRef.current = null;
    if (!open) {
      setUploading(false);
      setUploadProgress(null);
      return;
    }
    const nextProduct = product ? { ...product } : emptyProduct();
    setForm(nextProduct);
    setGallery(initialProductGallery(product));
    setPriceInput(String(nextProduct.price));
    setError("");
    setUploading(false);
    setUploadProgress(null);
  }, [open, product]);

  const update = <K extends keyof Product>(key: K, value: Product[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  // En un producto nuevo, la primera tanda de fotos reemplaza la imagen de
  // ejemplo inicial para que la primera foto subida sea la portada.
  const appendUploaded = (
    prev: ProductImage[],
    uploaded: ProductImage[],
  ): ProductImage[] => {
    const replacePlaceholder =
      !product && prev.length === 1 && imageOptions.includes(prev[0].url);
    const base = replacePlaceholder ? [] : prev;
    return [...base, ...uploaded].slice(0, PRODUCT_IMAGE_MAX_GALLERY);
  };

  const handleAddFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;

    const availableSlots = PRODUCT_IMAGE_MAX_GALLERY - gallery.length;
    if (availableSlots <= 0) {
      setError(
        `Puedes guardar hasta ${PRODUCT_IMAGE_MAX_GALLERY} fotos por producto.`,
      );
      return;
    }

    const selected = files.slice(0, availableSlots);
    const requestId = ++uploadRequestId.current;
    setError(
      files.length > availableSlots
        ? `Solo se agregaron ${availableSlots} fotos; el máximo es ${PRODUCT_IMAGE_MAX_GALLERY}.`
        : "",
    );
    setUploading(true);
    setUploadProgress({ done: 0, total: selected.length });
    const uploaded: ProductImage[] = [];

    try {
      for (const file of selected) {
        const url = await uploadProductImage(form.id, file);
        uploaded.push(uploadedProductImage(url));
        if (requestId === uploadRequestId.current) {
          setUploadProgress({ done: uploaded.length, total: selected.length });
        }
      }
      if (requestId === uploadRequestId.current) {
        setGallery((prev) => appendUploaded(prev, uploaded));
      }
    } catch (uploadError) {
      if (requestId === uploadRequestId.current) {
        if (uploaded.length > 0) {
          setGallery((prev) => appendUploaded(prev, uploaded));
        }
        setError(
          uploadError instanceof Error
            ? uploadError.message
            : "No se pudo subir la fotografía.",
        );
      }
    } finally {
      if (requestId === uploadRequestId.current) {
        setUploading(false);
        setUploadProgress(null);
      }
    }
  };

  const handleReplaceFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    const targetIndex = replaceIndexRef.current;
    replaceIndexRef.current = null;
    if (!file || targetIndex === null) return;

    const requestId = ++uploadRequestId.current;
    setError("");
    setUploading(true);
    setUploadProgress({ done: 0, total: 1 });
    try {
      const url = await uploadProductImage(form.id, file);
      if (requestId === uploadRequestId.current) {
        setGallery((prev) =>
          prev.map((image, index) =>
            index === targetIndex ? uploadedProductImage(url) : image,
          ),
        );
      }
    } catch (uploadError) {
      if (requestId === uploadRequestId.current) {
        setError(
          uploadError instanceof Error
            ? uploadError.message
            : "No se pudo reemplazar la fotografía.",
        );
      }
    } finally {
      if (requestId === uploadRequestId.current) {
        setUploading(false);
        setUploadProgress(null);
      }
    }
  };

  const markAsCover = (index: number) => {
    setGallery((prev) => {
      if (index <= 0 || index >= prev.length) return prev;
      const next = [...prev];
      const [selected] = next.splice(index, 1);
      return [selected, ...next];
    });
  };

  const moveImage = (index: number, direction: -1 | 1) => {
    setGallery((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const removeImage = (index: number) => {
    if (gallery.length <= 1) {
      setError("El producto necesita al menos una fotografía.");
      return;
    }
    setGallery((prev) => prev.filter((_, itemIndex) => itemIndex !== index));
  };

  const [stockFeedback, setStockFeedback] = useState<{
    url: string;
    id: string;
  } | null>(null);
  const feedbackTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (feedbackTimer.current) window.clearTimeout(feedbackTimer.current);
    },
    [],
  );

  const flashGalleryImage = (url: string, imageId: string) => {
    setStockFeedback({ url, id: imageId });
    if (feedbackTimer.current) window.clearTimeout(feedbackTimer.current);
    feedbackTimer.current = window.setTimeout(
      () => setStockFeedback(null),
      1400,
    );
  };

  const addStockImage = (url: string) => {
    setError("");
    const existingIndex = gallery.findIndex((image) => image.url === url);
    if (existingIndex >= 0) {
      if (existingIndex > 0) markAsCover(existingIndex);
      flashGalleryImage(url, gallery[existingIndex].id);
      return;
    }
    if (gallery.length >= PRODUCT_IMAGE_MAX_GALLERY) {
      setError(
        `Puedes guardar hasta ${PRODUCT_IMAGE_MAX_GALLERY} fotos por producto.`,
      );
      return;
    }
    const next: ProductImage = { id: newProductImageId(), url };
    setGallery((prev) => [...prev, next]);
    flashGalleryImage(url, next.id);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (uploading) {
      setError("Espera a que termine de subirse la fotografía.");
      return;
    }
    if (gallery.length === 0) {
      setError("Agrega al menos una fotografía para el producto.");
      return;
    }
    if (form.name.trim().length < 3) {
      setError("Agrega un nombre de al menos 3 caracteres.");
      return;
    }
    if (!form.description.trim()) {
      setError("Una descripción corta ayuda a vender el antojo.");
      return;
    }
    if (!isValidCopProductPrice(form.price)) {
      setError(
        `Ingresa un precio entre ${money(1_000)} y ${money(MAX_COP_PRODUCT_PRICE)} COP.`,
      );
      return;
    }
    onSave({
      ...form,
      name: form.name.trim(),
      description: form.description.trim(),
      image: gallery[0].url,
      images: gallery,
    });
  };

  const coverImage = gallery[0]?.url ?? form.image;
  const uploadLabel = uploadProgress
    ? uploadProgress.total > 1
      ? `Subiendo ${uploadProgress.done}/${uploadProgress.total}…`
      : "Subiendo…"
    : "Subir fotos";

  return (
    <Modal
      open={open}
      onClose={onClose}
      position="right"
      className="editor-drawer"
      label="Cerrar editor de producto"
    >
      <form onSubmit={submit}>
        <div className="order-drawer__head">
          <div>
            <span className="eyebrow eyebrow--small">{product ? "Editar producto" : "Nuevo producto"}</span>
            <h2>{product ? product.name : "Agrega un antojo"}</h2>
            <span>
              {form.isShared === false
                ? "Producto adicional: solo se muestra en esta sede."
                : "Se muestra en el menú compartido de todas las sedes."}
            </span>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar">
            <X size={19} />
          </button>
        </div>

        <div className="editor-preview">
          <img src={coverImage} alt="Vista previa del producto" />
          <div>
            <span className="product-card__category">{form.category}</span>
            <strong>{form.name || "Nombre del producto"}</strong>
            <span>{money(form.price)}</span>
          </div>
          <span className="editor-preview__badge">{form.available ? "Visible" : "Agotado"}</span>
        </div>

        <div className="editor-form">
          <label className="form-field">
            <span>Nombre</span>
            <input
              value={form.name}
              onChange={(event) => update("name", event.target.value)}
              placeholder="Ej. Taco de cochinita"
            />
          </label>
          <label className="form-field">
            <span>Descripción</span>
            <textarea
              value={form.description}
              onChange={(event) => update("description", event.target.value)}
              placeholder="Ingredientes, preparación y ese detalle que lo hace único..."
              rows={3}
            />
          </label>
          <div className="form-grid">
            <label className="form-field">
              <span>Precio (COP)</span>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={16}
                value={priceInput}
                onChange={(event) => {
                  const value = sanitizeCopPriceInput(event.target.value);
                  setPriceInput(value);
                  update("price", parseCopPriceInput(value));
                }}
                onBlur={() => {
                  const value = canonicalizeCopPriceInput(priceInput);
                  setPriceInput(value);
                  update("price", parseCopPriceInput(value));
                }}
                aria-label="Precio en pesos colombianos"
              />
            </label>
            <label className="form-field">
              <span>Categoría</span>
              <select
                value={form.category}
                onChange={(event) => update("category", event.target.value as Category)}
              >
                {categories.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="form-grid">
            <label className="form-field">
              <span>Tiempo de preparación</span>
              <input
                value={form.prepTime}
                onChange={(event) => update("prepTime", event.target.value)}
                placeholder="8 min"
              />
            </label>
            <label className="form-field">
              <span>Nivel de picante</span>
              <select
                value={form.spicy}
                onChange={(event) => update("spicy", Number(event.target.value) as Product["spicy"])}
              >
                <option value={0}>Sin picante</option>
                <option value={1}>Suave</option>
                <option value={2}>Medio</option>
                <option value={3}>Alto</option>
              </select>
            </label>
          </div>
          <label className="form-field">
            <span>Etiqueta <em>Opcional</em></span>
            <input
              value={form.badge ?? ""}
              onChange={(event) => update("badge", event.target.value)}
              placeholder="Ej. Nuevo, Favorito, El más pedido"
            />
          </label>

          <div className="editor-image-picker">
            <div className="editor-image-picker__head">
              <span>
                Fotos del producto{" "}
                <em>{gallery.length}/{PRODUCT_IMAGE_MAX_GALLERY}</em>
              </span>
              <button
                type="button"
                className="btn btn--outline btn--sm editor-upload-button"
                onClick={() => addInputRef.current?.click()}
                disabled={uploading || gallery.length >= PRODUCT_IMAGE_MAX_GALLERY}
              >
                <ImagePlus size={15} />
                {uploadLabel}
              </button>
            </div>
            <input
              ref={addInputRef}
              type="file"
              accept={PRODUCT_IMAGE_ACCEPT}
              multiple
              className="editor-image-input"
              onChange={(event) => void handleAddFiles(event)}
              aria-label="Subir fotografías del producto"
              disabled={uploading}
            />
            <input
              ref={replaceInputRef}
              type="file"
              accept={PRODUCT_IMAGE_ACCEPT}
              className="editor-image-input"
              onChange={(event) => void handleReplaceFile(event)}
              aria-label="Reemplazar fotografía del producto"
              disabled={uploading}
            />
            <small className="editor-image-hint">
              JPG, PNG o WebP. Puedes subir varias a la vez; la primera es la
              portada. Máximo {PRODUCT_IMAGE_MAX_GALLERY} fotos por producto.
            </small>

            {gallery.length > 0 && (
              <div className="editor-gallery">
                {gallery.map((image, index) => (
                  <article
                    className={`editor-gallery__item ${index === 0 ? "is-cover" : ""} ${
                      stockFeedback?.id === image.id ? "is-new" : ""
                    }`}
                    key={image.id}
                  >
                    <div className="editor-gallery__thumb">
                      <img
                        src={image.url}
                        alt={`Foto ${index + 1} de ${form.name || "producto"}`}
                      />
                      {index === 0 && (
                        <span className="editor-gallery__cover-badge">
                          <Star size={10} fill="currentColor" /> Portada
                        </span>
                      )}
                    </div>
                    <div className="editor-gallery__actions">
                      <div className="editor-gallery__cover-row">
                        {index === 0 ? (
                          <span className="editor-gallery__cover-label">
                            <Check size={12} /> Portada del menú
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="editor-gallery__cover-button"
                            onClick={() => markAsCover(index)}
                            disabled={uploading}
                          >
                            <Star size={12} /> Usar como portada
                          </button>
                        )}
                      </div>
                      <div className="editor-gallery__controls">
                        <button
                          type="button"
                          onClick={() => moveImage(index, -1)}
                          disabled={uploading || index === 0}
                          aria-label={`Mover foto ${index + 1} a la izquierda`}
                          title="Mover antes"
                        >
                          <ArrowLeft size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveImage(index, 1)}
                          disabled={uploading || index === gallery.length - 1}
                          aria-label={`Mover foto ${index + 1} a la derecha`}
                          title="Mover después"
                        >
                          <ArrowRight size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            replaceIndexRef.current = index;
                            replaceInputRef.current?.click();
                          }}
                          disabled={uploading}
                          aria-label={`Reemplazar foto ${index + 1}`}
                        >
                          <RefreshCw size={13} /> Reemplazar
                        </button>
                        <button
                          type="button"
                          className="is-danger"
                          onClick={() => removeImage(index)}
                          disabled={uploading || gallery.length <= 1}
                          aria-label={`Eliminar foto ${index + 1}`}
                          title={
                            gallery.length <= 1
                              ? "El producto necesita al menos una foto"
                              : "Eliminar foto"
                          }
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}

            <span className="editor-image-picker__caption">
              O elige una imagen de ejemplo (se agrega a la galería)
            </span>
            <div className="editor-image-grid">
              {imageOptions.map((image) => {
                const isCover = coverImage === image;
                const isIncluded = gallery.some((item) => item.url === image);
                return (
                  <button
                    type="button"
                    key={image}
                    className={
                      isCover
                        ? "is-active"
                        : isIncluded
                          ? "is-included"
                          : ""
                    }
                    onClick={() => addStockImage(image)}
                    disabled={uploading}
                    title={
                      isCover
                        ? "Portada actual"
                        : isIncluded
                          ? "Usar como portada"
                          : "Agregar a la galería"
                    }
                  >
                    <img src={image} alt="" />
                    {isCover && (
                      <span><Check size={13} /></span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="editor-toggles">
            <label>
              <span>
                <strong>Producto adicional solo para esta sede</strong>
                <small>
                  {form.isShared === false
                    ? "Solo se vende en esta sede; no aparece en las demás."
                    : "Apagado: se publica en el menú compartido de todas las sedes."}
                </small>
              </span>
              <span className="switch">
                <input
                  type="checkbox"
                  checked={form.isShared === false}
                  onChange={(event) => update("isShared", !event.target.checked)}
                  aria-label="Producto adicional solo para esta sede"
                />
                <span className="switch__track"><span className="switch__thumb" /></span>
              </span>
            </label>
            <label>
              <span>
                <strong>Disponible en el menú</strong>
                <small>Los clientes pueden pedirlo ahora en esta sede</small>
              </span>
              <span className="switch">
                <input
                  type="checkbox"
                  checked={form.available}
                  onChange={(event) => update("available", event.target.checked)}
                />
                <span className="switch__track"><span className="switch__thumb" /></span>
              </span>
            </label>
            <label>
              <span>
                <strong>Producto destacado</strong>
                <small>Aparece en recomendaciones y populares</small>
              </span>
              <span className="switch">
                <input
                  type="checkbox"
                  checked={form.popular}
                  onChange={(event) => update("popular", event.target.checked)}
                />
                <span className="switch__track"><span className="switch__thumb" /></span>
              </span>
            </label>
          </div>

          <FormError message={error} />

          <div className="editor-actions">
            <button type="button" className="btn btn--ghost" onClick={onClose}>Cancelar</button>
            <button
              type="submit"
              className="btn btn--primary"
              disabled={uploading}
            >
              <Check size={16} />
              {uploading
                ? "Subiendo foto…"
                : product
                  ? "Guardar cambios"
                  : form.isShared === false
                    ? "Agregar solo a esta sede"
                    : "Agregar al menú"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
