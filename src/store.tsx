import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  createInitialState,
  DELIVERY_FEE,
  seedReviews,
  STORE,
  tableZone,
} from "./data";
import type {
  AppState,
  CartLine,
  CustomerDetails,
  Order,
  OrderStatus,
  PaymentMethod,
  Product,
  Review,
  Role,
  StaffAccountProfile,
  ServiceType,
  StaffMember,
  StoreInfo,
  TableOrderInput,
  Theme,
} from "./types";
import { cartCount } from "./lib";
import {
  canConfirmWhatsapp,
  isWhatsappConfirmationVerified,
} from "./lib/whatsappConfirmation";
import { shouldAutoStartMeseroShift } from "./lib/staffManagement";
import {
  clearCheckoutIdempotencyKey,
  createIdempotencyKey,
} from "./lib/orderIdempotency";
import {
  blobToDataUrl,
  prepareProductImage,
} from "./lib/productImage";
import {
  isRecoverablePendingOrder,
  mergeRecoveredOrder,
} from "./lib/orderRecovery";
import { dataMode, supabase } from "./db/client";
import {
  confirmWhatsappRemote,
  cancelPendingOrderRemote,
  cleanupExpiredOrdersRemote,
  deleteProductRemote,
  deleteReviewRemote,
  ensureClientSession,
  fetchBusinessSettings,
  fetchOrders,
  fetchProducts,
  fetchReviews,
  fetchStaffAccountProfilesRemote,
  fetchStaff,
  getCustomerSession,
  getPendingOrderRemote,
  getStaffSession,
  insertReviewRemote,
  insertStaffRemote,
  removeStaffMemberRemote,
  payOrderRemote,
  payTableRemote,
  placeOrderRemote,
  placeTableOrderRemote,
  releaseTableRemote,
  reopenTableRemote,
  requestPasswordResetRemote,
  roleCanAccess,
  setProductAvailabilityRemote,
  setStaffStatusRemote,
  startMeseroShiftRemote,
  signInCustomerRemote,
  signInStaff,
  signInUnifiedRemote,
  signOutStaff,
  signUpCustomerRemote,
  updateBusinessSettingsRemote,
  updateOrderStatusRemote,
  updateStaffMemberRemote,
  updatePasswordRemote,
  uploadProductImageRemote,
  upsertProductRemote,
  type CustomerSession,
  type OrderStatusUpdateResult,
  type StaffSession,
} from "./db/api";

const STORAGE_KEY = "domitacos-demo-v2";
const UI_STORAGE_KEY = "domitacos-ui-v1";
const STORE_INFO_KEY = "domitacos-store-v1";
const DB_ERROR_EVENT = "domitacos:db-error";

function loadStoreInfo(): StoreInfo {
  try {
    const saved = window.localStorage.getItem(STORE_INFO_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<StoreInfo>;
      return {
        name: parsed.name?.trim() || STORE.name,
        address: parsed.address?.trim() || STORE.address,
        city: parsed.city?.trim() || STORE.city,
        phone: parsed.phone?.trim() || STORE.phone,
        hours: parsed.hours?.trim() || STORE.hours,
      };
    }
  } catch {
    // Si falla la lectura, se usa la configuración por defecto.
  }
  return { ...STORE };
}

interface SignInResult {
  ok: boolean;
  error?: string;
}

interface CustomerAuthResult extends SignInResult {
  needsConfirmation?: boolean;
}

interface AppContextValue {
  state: AppState;
  /** false mientras se cargan los datos de Supabase. */
  ready: boolean;
  storeInfo: StoreInfo;
  updateStoreInfo: (info: StoreInfo) => Promise<void>;
  staffSession: StaffSession | null;
  canConfirmOrderWhatsApp: boolean;
  fetchStaffAccountProfiles: () => Promise<StaffAccountProfile[]>;
  customerSession: CustomerSession | null;
  authBusy: boolean;
  authOpen: boolean;
  openAuth: () => void;
  closeAuth: () => void;
  authenticate: (email: string, password: string) => Promise<SignInResult>;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  signOut: () => Promise<void>;
  signInCustomer: (
    email: string,
    password: string,
  ) => Promise<CustomerAuthResult>;
  signUpCustomer: (
    fullName: string,
    email: string,
    password: string,
  ) => Promise<CustomerAuthResult>;
  signOutCustomer: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<SignInResult>;
  updatePassword: (password: string) => Promise<SignInResult>;
  productById: (id: string) => Product | undefined;
  activeOrder: Order | undefined;
  /** Pedido propio no entregado recuperado del servidor (aunque no esté verificado). */
  pendingOrder: Order | undefined;
  cartItems: number;
  setRole: (role: Role) => void;
  setTheme: (theme: Theme) => void;
  trackOrder: (orderId: string) => void;
  clearTrackingRequest: () => void;
  setServiceMode: (serviceType: ServiceType) => void;
  addToCart: (productId: string, quantity?: number, notes?: string) => void;
  setCartQuantity: (productId: string, quantity: number, notes?: string) => void;
  setCartLineNotes: (
    productId: string,
    previousNotes: string,
    nextNotes: string,
  ) => void;
  removeCartLine: (productId: string, notes?: string) => void;
  clearCart: () => void;
  replaceCart: (lines: CartLine[]) => void;
  placeOrder: (
    customer: CustomerDetails,
    payment: PaymentMethod,
    tip?: number,
    idempotencyKey?: string,
  ) => Promise<Order | null>;
  placeTableOrder: (input: TableOrderInput) => Promise<Order | null>;
  releaseTable: (tableNumber: number) => Promise<boolean>;
  payTable: (tableNumber: number, method: PaymentMethod) => Promise<number>;
  payOrder: (orderId: string, method: PaymentMethod) => Promise<number>;
  confirmOrderWhatsApp: (orderId: string) => Promise<void>;
  reopenTable: (tableNumber: number) => Promise<boolean>;
  updateOrderStatus: (
    orderId: string,
    status: OrderStatus,
    courier?: string,
  ) => Promise<boolean>;
  saveProduct: (product: Product) => Promise<void>;
  uploadProductImage: (productId: string, file: File) => Promise<string>;
  deleteProduct: (id: string) => Promise<void>;
  cancelPendingOrder: (orderId: string, restoreCart: boolean) => Promise<boolean>;
  toggleProductAvailability: (id: string) => Promise<void>;
  addStaffMember: (member: StaffMember) => Promise<void>;
  updateStaffMember: (member: StaffMember) => Promise<void>;
  removeStaffMember: (id: string) => Promise<void>;
  toggleStaffStatus: (id: string) => Promise<void>;
  addReview: (review: Omit<Review, "id" | "createdAt">) => Promise<void>;
  deleteReview: (reviewId: string) => Promise<void>;
  resetDemo: () => void;
  refreshData: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function messageFrom(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return "No se pudo conectar con la base de datos.";
}

function reportDbError(error: unknown): void {
  console.error("[DomiTacos]", error);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<string>(DB_ERROR_EVENT, { detail: messageFrom(error) }),
    );
  }
}

async function startMeseroShiftAfterLogin(
  session: StaffSession,
): Promise<void> {
  if (dataMode !== "supabase" || !shouldAutoStartMeseroShift(session.role)) {
    return;
  }
  try {
    const started = await startMeseroShiftRemote();
    if (!started) {
      reportDbError(
        new Error(
          "Vincula la cuenta del mesero con su ficha del equipo para iniciar el turno automáticamente.",
        ),
      );
    }
  } catch (error) {
    reportDbError(error);
  }
}

// ── Estado local (modo localStorage) ────────────────────────────────────────

function loadLocalState(): AppState {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as AppState;
      if (
        parsed &&
        Array.isArray(parsed.products) &&
        Array.isArray(parsed.orders) &&
        Array.isArray(parsed.staff) &&
        parsed.customer?.serviceType
      ) {
        return {
          ...parsed,
          theme: parsed.theme === "dark" ? "dark" : "light",
          reviews: Array.isArray(parsed.reviews) ? parsed.reviews : seedReviews,
          // La cocina ahora trabaja con dos estados: pendiente y listo.
          // Las comandas antiguas que quedaron "en preparación" vuelven a pendientes.
          // El domicilio tiene una tarifa fija de $6.000.
          orders: parsed.orders.map((order) => {
            const status =
              order.status === "preparing" ? ("pending" as const) : order.status;
            const deliveryFee =
              order.serviceType === "dine_in" ? 0 : DELIVERY_FEE;
            const tip = Math.max(0, order.tip ?? 0);
            // Los pedidos a domicilio entregados por el domiciliario ya están
            // cobrados; completamos el dato en estados guardados antes de este flujo.
            const paidAt =
              order.paidAt ??
              (status === "delivered" && order.serviceType === "delivery"
                ? order.updatedAt ?? order.createdAt
                : undefined);
            return {
              ...order,
              status,
              deliveryFee,
              paidAt,
              total: order.subtotal + deliveryFee + tip,
            };
          }),
        };
      }
    }
  } catch {
    // A fresh demo state is safer than a broken local copy.
  }
  return createInitialState();
}

// ── Estado de interfaz (modo Supabase) ──────────────────────────────────────
// El carrito, el tema y el pedido activo son del navegador; el resto vive en
// Postgres. Así la app no pisa la base con datos de demostración.

interface UiSnapshot {
  cart: AppState["cart"];
  customer: CustomerDetails;
  activeOrderId: string | null;
  trackingRequested: boolean;
  role: Role;
  theme: Theme;
}

function blankState(): AppState {
  return {
    products: [],
    orders: [],
    cart: [],
    customer: {
      name: "",
      phone: "",
      serviceType: "delivery",
      address: "",
      addressNotes: "",
    },
    activeOrderId: null,
    trackingRequested: false,
    role: "client",
    theme: "light",
    staff: [],
    reviews: [],
  };
}

function loadUiState(): AppState {
  const base = blankState();
  try {
    const saved = window.localStorage.getItem(UI_STORAGE_KEY);
    if (!saved) return base;
    const parsed = JSON.parse(saved) as Partial<UiSnapshot>;
    return {
      ...base,
      cart: Array.isArray(parsed.cart) ? parsed.cart : base.cart,
      customer:
        parsed.customer && typeof parsed.customer === "object"
          ? { ...base.customer, ...parsed.customer }
          : base.customer,
      activeOrderId:
        typeof parsed.activeOrderId === "string" ? parsed.activeOrderId : null,
      trackingRequested: parsed.trackingRequested === true,
      role: isRole(parsed.role) ? parsed.role : "client",
      theme: parsed.theme === "dark" ? "dark" : "light",
    };
  } catch {
    return base;
  }
}

function isRole(value: unknown): value is Role {
  return (
    value === "client" ||
    value === "admin" ||
    value === "kitchen" ||
    value === "mesero" ||
    value === "delivery" ||
    value === "superadmin"
  );
}

/** Devuelve los ítems de un pedido cancelado al carrito sin duplicar líneas. */
function mergeOrderIntoCart(order: Order, cart: CartLine[]): CartLine[] {
  const lines = new Map(
    cart.map((line) => [
      `${line.productId}\u0000${line.notes ?? ""}`,
      { ...line },
    ]),
  );
  for (const item of order.items) {
    const key = `${item.productId}\u0000${item.notes ?? ""}`;
    const existing = lines.get(key);
    if (existing) {
      existing.quantity += item.quantity;
    } else {
      lines.set(key, {
        productId: item.productId,
        quantity: item.quantity,
        notes: item.notes ?? "",
      });
    }
  }
  return [...lines.values()];
}

function initialState(): AppState {
  return dataMode === "supabase" ? loadUiState() : loadLocalState();
}

// ── Provider ────────────────────────────────────────────────────────────────

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(initialState);
  const [ready, setReady] = useState(dataMode === "local");
  const [staffSession, setStaffSession] = useState<StaffSession | null>(null);
  const [customerSession, setCustomerSession] = useState<CustomerSession | null>(
    null,
  );
  const [storeInfo, setStoreInfo] = useState<StoreInfo>(loadStoreInfo);
  const [authOpen, setAuthOpen] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const hydrated = useRef(false);
  const [recoveredOrder, setRecoveredOrder] = useState<Order | null>(null);
  const recoveredOrderRef = useRef<Order | null>(null);
  const recoveryRequestRef = useRef(0);

  const storeRecoveredOrder = useCallback((order: Order | null) => {
    recoveredOrderRef.current = order;
    setRecoveredOrder(order);
  }, []);

  const clearRecoveredOrder = useCallback(() => {
    recoveryRequestRef.current += 1;
    storeRecoveredOrder(null);
  }, [storeRecoveredOrder]);

  /**
   * Recupera del servidor el pedido propio no entregado. La RLS de lectura
   * directa oculta los pedidos sin verificar; esta RPC solo devuelve pedidos
   * del usuario autenticado actual. Las respuestas viejas se descartan.
   */
  const syncPendingOrder = useCallback(async () => {
    if (dataMode !== "supabase") return;
    const requestId = ++recoveryRequestRef.current;
    try {
      const pending = await getPendingOrderRemote();
      if (requestId !== recoveryRequestRef.current) return;
      const next =
        pending && isRecoverablePendingOrder(pending) ? pending : null;
      storeRecoveredOrder(next);
      if (next) {
        setState((prev) => ({
          ...prev,
          orders: mergeRecoveredOrder(prev.orders, next),
        }));
      }
    } catch (error) {
      // Un fallo puntual de recuperación no borra el pedido ya recuperado.
      reportDbError(error);
    }
  }, [storeRecoveredOrder]);

  // Persistencia: en local se guarda todo; en Supabase solo la interfaz.
  useEffect(() => {
    try {
      if (dataMode === "local") {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } else {
        const snapshot: UiSnapshot = {
          cart: state.cart,
          customer: state.customer,
          activeOrderId: state.activeOrderId,
          trackingRequested: state.trackingRequested,
          role: state.role,
          theme: state.theme,
        };
        window.localStorage.setItem(UI_STORAGE_KEY, JSON.stringify(snapshot));
      }
    } catch {
      // Persistence is a convenience; the prototype still works without it.
    }
  }, [state]);

  const refreshProducts = useCallback(async () => {
    if (dataMode !== "supabase") return;
    try {
      const products = await fetchProducts();
      setState((prev) => ({ ...prev, products }));
    } catch (error) {
      reportDbError(error);
    }
  }, []);

  const refreshOrders = useCallback(async (): Promise<Order[] | null> => {
    if (dataMode !== "supabase") return null;
    const ordersPromise = fetchOrders();
    const recoveryPromise = syncPendingOrder();
    try {
      const orders = await ordersPromise;
      await recoveryPromise;
      const merged = mergeRecoveredOrder(orders, recoveredOrderRef.current);
      setState((prev) => ({
        ...prev,
        orders: merged,
      }));
      return merged;
    } catch (error) {
      reportDbError(error);
      return null;
    }
  }, [syncPendingOrder]);

  useEffect(() => {
    if (dataMode !== "supabase" || !ready) return;
    const refreshVisibleOrders = () => {
      if (document.visibilityState === "visible") void refreshOrders();
    };
    window.addEventListener("focus", refreshVisibleOrders);
    document.addEventListener("visibilitychange", refreshVisibleOrders);
    return () => {
      window.removeEventListener("focus", refreshVisibleOrders);
      document.removeEventListener("visibilitychange", refreshVisibleOrders);
    };
  }, [ready, refreshOrders]);

  const refreshStaff = useCallback(async () => {
    if (dataMode !== "supabase") return;
    try {
      const staff = await fetchStaff();
      setState((prev) => ({ ...prev, staff }));
    } catch (error) {
      reportDbError(error);
    }
  }, []);

  const refreshReviews = useCallback(async () => {
    if (dataMode !== "supabase") return;
    try {
      const reviews = await fetchReviews();
      setState((prev) => ({ ...prev, reviews }));
    } catch (error) {
      reportDbError(error);
    }
  }, []);

  const refreshData = useCallback(async () => {
    if (dataMode !== "supabase") return;
    const session = staffSession ?? (await getStaffSession());
    if (session && !staffSession) setStaffSession(session);
    const [products, reviews, orders, staff] = await Promise.all([
      fetchProducts(),
      fetchReviews(),
      fetchOrders(),
      session ? fetchStaff() : Promise.resolve([] as StaffMember[]),
      session ? Promise.resolve() : syncPendingOrder(),
    ]);
    setState((prev) => ({
      ...prev,
      products,
      reviews,
      staff,
      orders: mergeRecoveredOrder(orders, recoveredOrderRef.current),
    }));
  }, [staffSession, syncPendingOrder]);

  // Carga inicial de Supabase.
  useEffect(() => {
    if (dataMode !== "supabase" || hydrated.current) return;
    hydrated.current = true;

    (async () => {
      try {
        const session = await getStaffSession();
        if (session) {
          setStaffSession(session);
          // La credencial define el panel: al recargar, el personal vuelve a su
          // vista asignada en lugar de quedar en la tienda.
          setState((prev) => ({ ...prev, role: session.role }));
        }
        else {
          // Un cliente con cuenta inicia sesión persistente; si no, se usa la
          // sesión anónima para que la tienda siga funcionando.
          const customer = await getCustomerSession().catch(() => null);
          if (customer) setCustomerSession(customer);
          else {
            // Si el acceso anónimo está desactivado, el menú público debe verse
            // igual: solo fallará la creación de pedidos, con un aviso claro.
            try {
              await ensureClientSession();
            } catch (error) {
              reportDbError(error);
            }
          }
        }

        const settings = await fetchBusinessSettings().catch(() => null);
        if (settings) {
          setStoreInfo((prev) => ({
            ...prev,
            name: settings.name || prev.name,
            address: settings.address || prev.address,
            phone: settings.phone || prev.phone,
            hours: settings.hours || prev.hours,
          }));
        }

        const [products, reviews, orders, staff] = await Promise.all([
          fetchProducts(),
          fetchReviews(),
          fetchOrders(),
          session ? fetchStaff() : Promise.resolve([] as StaffMember[]),
          session ? Promise.resolve() : syncPendingOrder(),
        ]);
        // Limpieza oportunista de pedidos expirados; si falla, no bloquea.
        void cleanupExpiredOrdersRemote();

        setState((prev) => {
          const mergedOrders = mergeRecoveredOrder(
            orders,
            recoveredOrderRef.current,
          );
          // Si el usuario ya pidió algo mientras cargaba, no lo pisamos.
          const pendingRemote = prev.orders.filter(
            (order) => !mergedOrders.some((item) => item.id === order.id),
          );
          return {
            ...prev,
            products,
            reviews,
            orders: [...pendingRemote, ...mergedOrders],
            staff,
          };
        });
      } catch (error) {
        reportDbError(error);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  // Realtime: cocina, mesero y cliente ven los cambios sin recargar.
  useEffect(() => {
    if (dataMode !== "supabase" || !ready || !supabase) return;
    const client = supabase;
    const channel = client
      .channel(`domitacos-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders" },
        () => {
          void refreshOrders();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "order_items" },
        () => {
          void refreshOrders();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "products" },
        () => {
          void refreshProducts();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "reviews" },
        () => {
          void refreshReviews();
        },
      );

    // Staff rows are protected by staff-only RLS, so only authenticated team
    // sessions subscribe to roster/status changes.
    if (staffSession) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "staff" },
        () => {
          void refreshStaff();
        },
      );
    }

    channel.subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [ready, staffSession, refreshOrders, refreshProducts, refreshReviews, refreshStaff]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (dataMode !== "supabase") return { ok: true };
    setAuthBusy(true);
    try {
      const session = await signInStaff(email, password);
      setCustomerSession(null);
      setStaffSession(session);
      clearRecoveredOrder();
      clearCheckoutIdempotencyKey();
      setState((prev) => ({ ...prev, role: session.role }));
      await startMeseroShiftAfterLogin(session);
      const [staff, orders, products, reviews] = await Promise.all([
        fetchStaff(),
        fetchOrders(),
        fetchProducts(),
        fetchReviews(),
      ]);
      setState((prev) => ({ ...prev, staff, orders, products, reviews }));
      return { ok: true };
    } catch (error) {
      return { ok: false, error: messageFrom(error) };
    } finally {
      setAuthBusy(false);
    }
  }, [clearRecoveredOrder]);

  const signOut = useCallback(async () => {
    if (dataMode !== "supabase") return;
    setAuthBusy(true);
    try {
      await signOutStaff();
      setStaffSession(null);
      setCustomerSession(null);
      clearRecoveredOrder();
      clearCheckoutIdempotencyKey();
      setState((prev) => ({ ...prev, role: "client", staff: [] }));
      await ensureClientSession();
      const [orders, reviews] = await Promise.all([
        fetchOrders(),
        fetchReviews(),
        syncPendingOrder(),
      ]);
      setState((prev) => ({
        ...prev,
        orders: mergeRecoveredOrder(orders, recoveredOrderRef.current),
        reviews,
      }));
    } catch (error) {
      reportDbError(error);
    } finally {
      setAuthBusy(false);
    }
  }, [clearRecoveredOrder, syncPendingOrder]);

  const applyCustomerSession = useCallback(
    async (session: CustomerSession) => {
      setCustomerSession(session);
      setStaffSession(null);
      setAuthOpen(false);
      clearRecoveredOrder();
      clearCheckoutIdempotencyKey();
      try {
        const [orders, products, reviews] = await Promise.all([
          fetchOrders(),
          fetchProducts(),
          fetchReviews(),
          syncPendingOrder(),
        ]);
        const mergedOrders = mergeRecoveredOrder(
          orders,
          recoveredOrderRef.current,
        );
        const active =
          orders.find((order) => order.status !== "delivered") ?? orders[0];
        setState((prev) => ({
          ...prev,
          role: "client",
          orders: mergedOrders,
          products,
          reviews,
          activeOrderId: active?.id ?? null,
        }));
      } catch (error) {
        reportDbError(error);
        setState((prev) => ({ ...prev, role: "client" }));
      }
    },
    [clearRecoveredOrder, syncPendingOrder],
  );

  const updateStoreInfo = useCallback(async (info: StoreInfo) => {
    if (dataMode === "supabase") {
      await updateBusinessSettingsRemote({
        name: info.name,
        address: info.address,
        phone: info.phone,
        hours: info.hours,
      });
    } else {
      try {
        window.localStorage.setItem(STORE_INFO_KEY, JSON.stringify(info));
      } catch {
        // La preferencia es una comodidad; no bloquea el cambio en pantalla.
      }
    }
    setStoreInfo(info);
  }, []);

  const openAuth = useCallback(() => {
    if (dataMode === "supabase") setAuthOpen(true);
  }, []);

  const closeAuth = useCallback(() => setAuthOpen(false), []);

  const authenticate = useCallback(
    async (email: string, password: string): Promise<SignInResult> => {
      if (dataMode !== "supabase") {
        return {
          ok: false,
          error: "El acceso con cuenta requiere Supabase conectado.",
        };
      }
      try {
        const result = await signInUnifiedRemote(email, password);
        if (result.kind === "staff") {
          setCustomerSession(null);
          setStaffSession(result.staff);
          setAuthOpen(false);
          clearRecoveredOrder();
          clearCheckoutIdempotencyKey();
          setState((prev) => ({ ...prev, role: result.staff.role }));
          await startMeseroShiftAfterLogin(result.staff);
          try {
            const [staff, orders, products, reviews] = await Promise.all([
              fetchStaff(),
              fetchOrders(),
              fetchProducts(),
              fetchReviews(),
            ]);
            setState((prev) => ({
              ...prev,
              staff,
              orders,
              products,
              reviews,
            }));
          } catch (error) {
            reportDbError(error);
          }
        } else {
          setAuthOpen(false);
          await applyCustomerSession(result.customer);
        }
        return { ok: true };
      } catch (error) {
        try {
          await ensureClientSession();
        } catch {
          // La tienda sigue mostrando el error de conexión si aplica.
        }
        return { ok: false, error: messageFrom(error) };
      }
    },
    [applyCustomerSession, clearRecoveredOrder],
  );

  const signInCustomer = useCallback(
    async (email: string, password: string): Promise<CustomerAuthResult> => {
      if (dataMode !== "supabase") {
        return {
          ok: false,
          error: "Las cuentas de cliente están disponibles con Supabase conectado.",
        };
      }
      try {
        const session = await signInCustomerRemote(email, password);
        await applyCustomerSession(session);
        return { ok: true };
      } catch (error) {
        // Si el intento falló, la tienda debe seguir navegable como invitado.
        try {
          await ensureClientSession();
        } catch {
          // El aviso de conexión ya se muestra desde el store.
        }
        return { ok: false, error: messageFrom(error) };
      }
    },
    [applyCustomerSession],
  );

  const signUpCustomer = useCallback(
    async (
      fullName: string,
      email: string,
      password: string,
    ): Promise<CustomerAuthResult> => {
      if (dataMode !== "supabase") {
        return {
          ok: false,
          error: "Las cuentas de cliente están disponibles con Supabase conectado.",
        };
      }
      try {
        const result = await signUpCustomerRemote(fullName, email, password);
        if (result.session) {
          await applyCustomerSession(result.session);
          return { ok: true };
        }
        // Si Supabase exige confirmar el correo, la tienda sigue disponible con
        // la sesión anónima mientras el cliente confirma.
        try {
          await ensureClientSession();
        } catch {
          // El aviso ya se muestra al cargar la app; no bloquea el registro.
        }
        return { ok: true, needsConfirmation: true };
      } catch (error) {
        try {
          await ensureClientSession();
        } catch {
          // La tienda sigue mostrando el error de conexión si aplica.
        }
        return { ok: false, error: messageFrom(error) };
      }
    },
    [applyCustomerSession],
  );

  const signOutCustomer = useCallback(async () => {
    if (dataMode !== "supabase") return;
    try {
      await signOutStaff();
      setCustomerSession(null);
      setStaffSession(null);
      clearRecoveredOrder();
      clearCheckoutIdempotencyKey();
      setState((prev) => ({
        ...prev,
        role: "client",
        activeOrderId: null,
        orders: [],
        cart: [],
      }));
      await ensureClientSession();
      const [orders, reviews] = await Promise.all([
        fetchOrders(),
        fetchReviews(),
        syncPendingOrder(),
      ]);
      setState((prev) => ({
        ...prev,
        orders: mergeRecoveredOrder(orders, recoveredOrderRef.current),
        reviews,
      }));
    } catch (error) {
      reportDbError(error);
    }
  }, [clearRecoveredOrder, syncPendingOrder]);

  const requestPasswordReset = useCallback(
    async (email: string): Promise<SignInResult> => {
      if (dataMode !== "supabase") {
        return {
          ok: false,
          error: "La recuperación por correo requiere Supabase conectado.",
        };
      }
      try {
        await requestPasswordResetRemote(email);
        return { ok: true };
      } catch (error) {
        return { ok: false, error: messageFrom(error) };
      }
    },
    [],
  );

  const updatePassword = useCallback(
    async (password: string): Promise<SignInResult> => {
      if (dataMode !== "supabase") {
        return {
          ok: false,
          error: "El cambio de contraseña requiere Supabase conectado.",
        };
      }
      try {
        await updatePasswordRemote(password);
        return { ok: true };
      } catch (error) {
        return { ok: false, error: messageFrom(error) };
      }
    },
    [],
  );

  const setRole = useCallback(
    (role: Role) => {
      if (
        dataMode === "supabase" &&
        staffSession &&
        role !== "client" &&
        !roleCanAccess(role, staffSession.role)
      ) {
        return;
      }
      setState((prev) => ({ ...prev, role }));
    },
    [staffSession],
  );

  const setTheme = useCallback((theme: Theme) => {
    setState((prev) => ({ ...prev, theme }));
  }, []);

  const trackOrder = useCallback((orderId: string) => {
    setState((prev) => {
      const order = prev.orders.find((item) => item.id === orderId);
      if (!order || !isWhatsappConfirmationVerified({
        confirmedAt: order.whatsappConfirmedAt,
        confirmedBy: order.whatsappConfirmedBy,
      })) {
        return prev;
      }
      return {
        ...prev,
        activeOrderId: orderId,
        trackingRequested: true,
        role: "client",
      };
    });
  }, []);

  const clearTrackingRequest = useCallback(() => {
    setState((prev) =>
      prev.trackingRequested ? { ...prev, trackingRequested: false } : prev,
    );
  }, []);

  const fetchStaffAccountProfiles =
    useCallback(async (): Promise<StaffAccountProfile[]> => {
      if (dataMode !== "supabase") return [];
      return fetchStaffAccountProfilesRemote();
    }, []);

  const setServiceMode = useCallback((serviceType: ServiceType) => {
    setState((prev) => ({
      ...prev,
      customer: { ...prev.customer, serviceType },
    }));
  }, []);

  const addToCart = useCallback((productId: string, quantity = 1, notes = "") => {
    setState((prev) => {
      const product = prev.products.find((item) => item.id === productId);
      if (!product || !product.available) return prev;
      const existing = prev.cart.find(
        (line) => line.productId === productId && line.notes === notes,
      );
      const cart = existing
        ? prev.cart.map((line) =>
            line === existing ? { ...line, quantity: line.quantity + quantity } : line,
          )
        : [...prev.cart, { productId, quantity, notes }];
      return { ...prev, cart };
    });
  }, []);

  const setCartQuantity = useCallback(
    (productId: string, quantity: number, notes = "") => {
      setState((prev) => {
        if (quantity <= 0) {
          return {
            ...prev,
            cart: prev.cart.filter(
              (line) => !(line.productId === productId && line.notes === notes),
            ),
          };
        }
        const exists = prev.cart.some(
          (line) => line.productId === productId && line.notes === notes,
        );
        return {
          ...prev,
          cart: exists
            ? prev.cart.map((line) =>
                line.productId === productId && line.notes === notes
                  ? { ...line, quantity }
                  : line,
              )
            : [...prev.cart, { productId, quantity, notes }],
        };
      });
    },
    [],
  );

  const setCartLineNotes = useCallback(
    (productId: string, previousNotes: string, nextNotes: string) => {
      const normalized = nextNotes.trim();
      if (normalized === previousNotes) return;
      setState((prev) => {
        const source = prev.cart.find(
          (line) => line.productId === productId && line.notes === previousNotes,
        );
        if (!source) return prev;
        const remaining = prev.cart.filter(
          (line) => !(line.productId === productId && line.notes === previousNotes),
        );
        const mergeTarget = remaining.find(
          (line) => line.productId === productId && line.notes === normalized,
        );
        const cart = mergeTarget
          ? remaining.map((line) =>
              line === mergeTarget
                ? { ...line, quantity: line.quantity + source.quantity }
                : line,
            )
          : [...remaining, { ...source, notes: normalized }];
        return { ...prev, cart };
      });
    },
    [],
  );

  const removeCartLine = useCallback((productId: string, notes = "") => {
    setState((prev) => ({
      ...prev,
      cart: prev.cart.filter(
        (line) => !(line.productId === productId && line.notes === notes),
      ),
    }));
  }, []);

  const clearCart = useCallback(() => {
    setState((prev) => ({ ...prev, cart: [] }));
  }, []);

  const replaceCart = useCallback((lines: CartLine[]) => {
    setState((prev) => ({
      ...prev,
      cart: lines
        .filter(
          (line) =>
            line.quantity > 0 &&
            prev.products.some(
              (product) => product.id === line.productId && product.available,
            ),
        )
        .map((line) => ({ ...line })),
    }));
  }, []);

  const placeOrder = useCallback(
    async (
      customer: CustomerDetails,
      payment: PaymentMethod,
      tip = 0,
      idempotencyKey?: string,
    ): Promise<Order | null> => {
      if (!state.cart.length) return null;

      if (dataMode === "supabase") {
        const dineIn = customer.serviceType === "dine_in";
        const tableNumber = dineIn ? (customer.tableNumber ?? 7) : undefined;
        const zone = dineIn ? (customer.tableZone ?? tableZone(tableNumber)) : undefined;
        const tipAmount = Math.max(0, Math.round(tip));
        const key = idempotencyKey?.trim() || createIdempotencyKey();
        try {
          const order = await placeOrderRemote({
            serviceType: customer.serviceType,
            tableNumber,
            customerName: customer.name,
            phone: customer.phone,
            address: dineIn ? `Mesa ${tableNumber} · ${zone}` : customer.address,
            addressNotes: dineIn
              ? "Servicio en mesa · Local físico"
              : customer.addressNotes,
            addressLatitude: dineIn ? undefined : customer.addressLatitude,
            addressLongitude: dineIn ? undefined : customer.addressLongitude,
            paymentMethod: payment,
            tip: tipAmount,
            etaMinutes: dineIn ? 22 : 38,
            items: state.cart.map((line) => ({
              productId: line.productId,
              quantity: line.quantity,
              notes: line.notes,
            })),
            idempotencyKey: key,
          });
          // El pedido recién creado es el pendiente propio hasta que el equipo
          // lo valide o lo entregue; así se puede recuperar sin recargar.
          recoveryRequestRef.current += 1;
          storeRecoveredOrder(isRecoverablePendingOrder(order) ? order : null);
          setState((prev) => ({
            ...prev,
            orders: [order, ...prev.orders.filter((item) => item.id !== order.id)],
            cart: [],
            customer,
            activeOrderId: order.id,
          }));
          return order;
        } catch (error) {
          // El checkout necesita conocer el motivo real para no mostrar una
          // confirmación falsa ni un aviso genérico.
          throw error instanceof Error ? error : new Error(messageFrom(error));
        }
      }

      const items = state.cart
        .map((line) => {
          const product = state.products.find((item) => item.id === line.productId);
          if (!product) return null;
          return {
            productId: product.id,
            name: product.name,
            price: product.price,
            quantity: line.quantity,
            notes: line.notes,
            image: product.image,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      if (!items.length) return null;

      const subtotal = items.reduce((sum, line) => sum + line.price * line.quantity, 0);
      const dineIn = customer.serviceType === "dine_in";
      const deliveryFee = dineIn ? 0 : DELIVERY_FEE;
      const tipAmount = Math.max(0, Math.round(tip));
      const maxCode = state.orders.reduce((max, order) => {
        const numeric = Number(order.code.replace(/\D/g, ""));
        return Number.isFinite(numeric) ? Math.max(max, numeric) : max;
      }, 1048);
      const code = `DT-${maxCode + 1}`;
      const now = Date.now();
      const tableNumber = dineIn ? (customer.tableNumber ?? 7) : undefined;
      const zone =
        dineIn ? (customer.tableZone ?? tableZone(tableNumber)) : undefined;
      const order: Order = {
        id: `ord-${maxCode + 1}`,
        code,
        createdAt: now,
        updatedAt: now,
        status: "pending",
        serviceType: customer.serviceType,
        tableNumber,
        tableZone: zone,
        customerName: customer.name,
        phone: customer.phone,
        address: dineIn ? `Mesa ${tableNumber} · ${zone}` : customer.address,
        addressNotes: dineIn
          ? "Servicio en mesa · Local físico"
          : customer.addressNotes,
        addressLatitude: dineIn ? undefined : customer.addressLatitude,
        addressLongitude: dineIn ? undefined : customer.addressLongitude,
        paymentMethod: payment,
        paymentNotes: customer.paymentNotes?.trim() ?? "",
        items,
        subtotal,
        deliveryFee,
        total: subtotal + deliveryFee + tipAmount,
        tip: tipAmount,
        etaMinutes: dineIn ? 22 : 38,
      };

      setState((prev) => ({
        ...prev,
        orders: [order, ...prev.orders],
        cart: [],
        customer,
        activeOrderId: order.id,
      }));
      return order;
    },
    [state.cart, state.orders, state.products, storeRecoveredOrder],
  );

  const updateOrderStatus = useCallback(
    async (
      orderId: string,
      status: OrderStatus,
      courier?: string,
    ): Promise<boolean> => {
      const updatedAt = Date.now();
      const existing = state.orders.find((order) => order.id === orderId);
      // El domiciliario cobra al confirmar la entrega. En mesa el cobro se
      // registra aparte con payTable, así que no marcamos pagado aquí.
      const autoPaidAt =
        status === "delivered" && courier && !existing?.paidAt
          ? updatedAt
          : undefined;
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((order) =>
          order.id === orderId
            ? {
                ...order,
                status,
                updatedAt,
                courier: courier ?? order.courier,
                paidAt: order.paidAt ?? autoPaidAt,
              }
            : order,
        ),
      }));

      if (dataMode !== "supabase") return true;

      const applyResult = (result: OrderStatusUpdateResult) => {
        setState((prev) => ({
          ...prev,
          orders: prev.orders.map((order) =>
            order.id === orderId
              ? {
                  ...order,
                  status: result.status,
                  updatedAt: result.updatedAt,
                  courier: result.courier ?? order.courier,
                  paidAt: result.paidAt ?? order.paidAt,
                  version: result.version,
                }
              : order,
          ),
        }));
      };

      try {
        // La RPC valida la transición, bloquea la fila y compara la versión:
        // si otra persona modificó el pedido, devuelve 40001 y reconciliamos.
        const result = await updateOrderStatusRemote(
          orderId,
          status,
          courier,
          autoPaidAt,
          existing?.version,
        );
        applyResult(result);
        return true;
      } catch (error) {
        const isVersionConflict =
          (error as { code?: string } | null)?.code === "40001";
        const freshOrders = await refreshOrders();
        // Conflicto de versión: reintenta una sola vez con la versión real.
        // La RPC vuelve a validar rol y transición en el servidor.
        if (isVersionConflict && freshOrders) {
          const fresh = freshOrders.find((order) => order.id === orderId);
          if (fresh && fresh.status !== status) {
            try {
              const result = await updateOrderStatusRemote(
                orderId,
                status,
                courier,
                autoPaidAt,
                fresh.version,
              );
              applyResult(result);
              return true;
            } catch (retryError) {
              reportDbError(retryError);
              await refreshOrders();
              return false;
            }
          }
        }
        reportDbError(error);
        return false;
      }
    },
    [refreshOrders, state.orders],
  );

  const confirmOrderWhatsApp = useCallback(
    async (orderId: string) => {
      const role = dataMode === "supabase" ? staffSession?.role : state.role;
      if (!canConfirmWhatsapp(role)) {
        throw new Error("Tu perfil no puede validar pedidos por WhatsApp.");
      }

      if (dataMode === "supabase") {
        if (!staffSession) {
          throw new Error("Inicia sesión con un perfil autorizado para validar.");
        }
        try {
          const confirmation = await confirmWhatsappRemote(orderId);
          setState((prev) => ({
            ...prev,
            orders: prev.orders.map((order) =>
              order.id === orderId
                ? {
                    ...order,
                    whatsappConfirmedAt: confirmation.confirmedAt,
                    whatsappConfirmedBy: confirmation.confirmedBy,
                    updatedAt: Date.now(),
                  }
                : order,
            ),
          }));
        } catch (error) {
          reportDbError(error);
          await refreshOrders();
          throw error instanceof Error
            ? error
            : new Error(messageFrom(error));
        }
        return;
      }

      const confirmedAt = Date.now();
      const confirmedBy = staffSession?.id ?? role;
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((order) =>
          order.id === orderId
            ? {
                ...order,
                whatsappConfirmedAt: order.whatsappConfirmedAt ?? confirmedAt,
                whatsappConfirmedBy: order.whatsappConfirmedBy ?? confirmedBy,
                updatedAt: confirmedAt,
              }
            : order,
        ),
      }));
    },
    [refreshOrders, staffSession, state.role],
  );

  const placeTableOrder = useCallback(
    async (input: TableOrderInput): Promise<Order | null> => {
      if (dataMode === "supabase") {
        try {
          const order = await placeTableOrderRemote(input);
          setState((prev) => ({
            ...prev,
            orders: [order, ...prev.orders.filter((item) => item.id !== order.id)],
          }));
          return order;
        } catch (error) {
          reportDbError(error);
          return null;
        }
      }

      const items = input.items
        .filter((line) => line.quantity > 0)
        .map((line) => {
          const product = state.products.find((item) => item.id === line.productId);
          if (!product || !product.available) return null;
          return {
            productId: product.id,
            name: product.name,
            price: product.price,
            quantity: Math.round(line.quantity),
            notes: line.notes?.trim() ?? "",
            image: product.image,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      if (!items.length) return null;

      const subtotal = items.reduce((sum, line) => sum + line.price * line.quantity, 0);
      const maxCode = state.orders.reduce((max, order) => {
        const numeric = Number(order.code.replace(/\D/g, ""));
        return Number.isFinite(numeric) ? Math.max(max, numeric) : max;
      }, 1048);
      const code = `DT-${maxCode + 1}`;
      const now = Date.now();
      const zone = tableZone(input.tableNumber);
      const customerName = input.customerName.trim() || `Mesa ${input.tableNumber}`;
      const order: Order = {
        id: `ord-${maxCode + 1}`,
        code,
        createdAt: now,
        updatedAt: now,
        status: "pending",
        serviceType: "dine_in",
        tableNumber: input.tableNumber,
        tableZone: zone,
        customerName,
        phone: input.phone?.trim() ?? "",
        address: `Mesa ${input.tableNumber} · ${zone}`,
        addressNotes: "Servicio en mesa · Local físico",
        paymentMethod: input.paymentMethod,
        items,
        subtotal,
        deliveryFee: 0,
        total: subtotal,
        etaMinutes: 22,
        waiter: input.waiter,
      };

      setState((prev) => ({
        ...prev,
        orders: [order, ...prev.orders],
      }));
      return order;
    },
    [state.orders, state.products],
  );

  const payTable = useCallback(
    async (tableNumber: number, method: PaymentMethod): Promise<number> => {
      const pending = state.orders.filter(
        (order) =>
          order.serviceType === "dine_in" &&
          order.tableNumber === tableNumber &&
          !order.tableReleasedAt &&
          !order.paidAt,
      );
      if (!pending.length) return 0;

      const paidAt = Date.now();
      const expected = pending.reduce((sum, order) => sum + order.total, 0);
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((order) =>
          order.serviceType === "dine_in" &&
          order.tableNumber === tableNumber &&
          !order.tableReleasedAt &&
          !order.paidAt
            ? {
                ...order,
                paidAt,
                paymentMethod: method,
                updatedAt: paidAt,
              }
            : order,
        ),
      }));

      if (dataMode !== "supabase") return expected;

      try {
        const amount = await payTableRemote(tableNumber, method);
        void refreshOrders();
        return amount || expected;
      } catch (error) {
        reportDbError(error);
        await refreshOrders();
        return 0;
      }
    },
    [state.orders, refreshOrders],
  );

  const payOrder = useCallback(
    async (orderId: string, method: PaymentMethod): Promise<number> => {
      const order = state.orders.find((item) => item.id === orderId);
      if (!order || order.paidAt) return 0;

      const paidAt = Date.now();
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((item) =>
          item.id === orderId
            ? {
                ...item,
                paidAt,
                paymentMethod: method,
                updatedAt: paidAt,
              }
            : item,
        ),
      }));

      if (dataMode !== "supabase") return order.total;

      try {
        const amount = await payOrderRemote(orderId, method);
        void refreshOrders();
        return amount || order.total;
      } catch (error) {
        reportDbError(error);
        await refreshOrders();
        return 0;
      }
    },
    [state.orders, refreshOrders],
  );

  const reopenTable = useCallback(
    async (tableNumber: number): Promise<boolean> => {
      const hasPaid = state.orders.some(
        (order) =>
          order.serviceType === "dine_in" &&
          order.tableNumber === tableNumber &&
          !order.tableReleasedAt &&
          order.paidAt,
      );
      if (!hasPaid) return false;

      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((order) =>
          order.serviceType === "dine_in" &&
          order.tableNumber === tableNumber &&
          !order.tableReleasedAt
            ? { ...order, paidAt: undefined }
            : order,
        ),
      }));

      if (dataMode !== "supabase") return true;

      try {
        const ok = await reopenTableRemote(tableNumber);
        void refreshOrders();
        return ok;
      } catch (error) {
        reportDbError(error);
        await refreshOrders();
        return false;
      }
    },
    [state.orders, refreshOrders],
  );

  const releaseTable = useCallback(
    async (tableNumber: number): Promise<boolean> => {
      const tableOrders = state.orders.filter(
        (order) =>
          order.serviceType === "dine_in" &&
          order.tableNumber === tableNumber &&
          !order.tableReleasedAt,
      );
      if (
        tableOrders.length === 0 ||
        tableOrders.some((order) => order.status !== "delivered") ||
        tableOrders.some((order) => !order.paidAt)
      ) {
        return false;
      }

      const releasedAt = Date.now();
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((order) =>
          order.serviceType === "dine_in" &&
          order.tableNumber === tableNumber &&
          !order.tableReleasedAt
            ? { ...order, tableReleasedAt: releasedAt }
            : order,
        ),
      }));

      if (dataMode !== "supabase") return true;

      try {
        const ok = await releaseTableRemote(tableNumber);
        void refreshOrders();
        return ok;
      } catch (error) {
        reportDbError(error);
        await refreshOrders();
        return false;
      }
    },
    [state.orders, refreshOrders],
  );

  const saveProduct = useCallback(
    async (product: Product) => {
      const gallery = product.images?.filter((image) =>
        Boolean(image.url?.trim()),
      );
      const normalized: Product =
        gallery && gallery.length > 0
          ? { ...product, image: gallery[0].url, images: gallery }
          : { ...product, images: gallery };

      setState((prev) => {
        const exists = prev.products.some((item) => item.id === normalized.id);
        return {
          ...prev,
          products: exists
            ? prev.products.map((item) =>
                item.id === normalized.id ? normalized : item,
              )
            : [...prev.products, normalized],
        };
      });

      if (dataMode !== "supabase") return;
      try {
        await upsertProductRemote(normalized);
        await refreshProducts();
      } catch (error) {
        reportDbError(error);
        await refreshProducts();
      }
    },
    [refreshProducts],
  );

  const uploadProductImage = useCallback(
    async (productId: string, file: File) => {
      const prepared = await prepareProductImage(file);
      if (dataMode === "supabase") {
        return uploadProductImageRemote(
          productId,
          prepared.blob,
          prepared.extension,
        );
      }
      return blobToDataUrl(prepared.blob);
    },
    [],
  );

  const deleteProduct = useCallback(
    async (id: string) => {
      setState((prev) => ({
        ...prev,
        products: prev.products.filter((product) => product.id !== id),
        cart: prev.cart.filter((line) => line.productId !== id),
      }));

      if (dataMode !== "supabase") return;
      try {
        await deleteProductRemote(id);
        await refreshProducts();
      } catch (error) {
        reportDbError(error);
        await refreshProducts();
      }
    },
    [refreshProducts],
  );

  /** Cancela el pedido pendiente y, si se pide, devuelve sus ítems al carrito. */
  const cancelPendingOrder = useCallback(
    async (orderId: string, restoreCart: boolean): Promise<boolean> => {
      const order = state.orders.find((item) => item.id === orderId);
      if (dataMode === "supabase") {
        try {
          await cancelPendingOrderRemote(orderId);
        } catch (error) {
          reportDbError(error);
          return false;
        }
      }
      setState((prev) => ({
        ...prev,
        orders: prev.orders.filter((item) => item.id !== orderId),
        activeOrderId:
          prev.activeOrderId === orderId ? null : prev.activeOrderId,
        cart:
          restoreCart && order
            ? mergeOrderIntoCart(order, prev.cart)
            : prev.cart,
      }));
      clearRecoveredOrder();
      clearCheckoutIdempotencyKey();
      return true;
    },
    [state.orders],
  );

  const toggleProductAvailability = useCallback(    async (id: string) => {
      const current = state.products.find((product) => product.id === id);
      if (!current) return;
      const nextAvailable = !current.available;

      setState((prev) => ({
        ...prev,
        products: prev.products.map((product) =>
          product.id === id
            ? { ...product, available: nextAvailable }
            : product,
        ),
      }));

      if (dataMode !== "supabase") return;
      try {
        await setProductAvailabilityRemote(id, nextAvailable);
      } catch (error) {
        reportDbError(error);
        await refreshProducts();
      }
    },
    [state.products, refreshProducts],
  );

  const addStaffMember = useCallback(
    async (member: StaffMember) => {
      if (dataMode === "supabase") {
        try {
          await insertStaffRemote(member);
          await refreshStaff();
          return;
        } catch (error) {
          reportDbError(error);
          throw error instanceof Error ? error : new Error(messageFrom(error));
        }
      }
      setState((prev) => ({ ...prev, staff: [member, ...prev.staff] }));
    },
    [refreshStaff],
  );

  const updateStaffMember = useCallback(
    async (member: StaffMember) => {
      const updated: StaffMember = {
        ...member,
        name: member.name.trim(),
        phone: member.phone.trim(),
        shift: member.shift.trim(),
      };
      if (dataMode === "supabase") {
        try {
          await updateStaffMemberRemote(updated);
          await refreshStaff();
        } catch (error) {
          reportDbError(error);
          throw error instanceof Error ? error : new Error(messageFrom(error));
        }
        return;
      }
      setState((prev) => ({
        ...prev,
        staff: prev.staff.map((current) =>
          current.id === updated.id ? updated : current,
        ),
      }));
    },
    [refreshStaff],
  );

  const removeStaffMember = useCallback(
    async (id: string) => {
      if (dataMode === "supabase") {
        try {
          const removed = await removeStaffMemberRemote(id);
          if (!removed) throw new Error("No se encontró la ficha del equipo.");
          await refreshStaff();
        } catch (error) {
          reportDbError(error);
          throw error instanceof Error ? error : new Error(messageFrom(error));
        }
        return;
      }
      setState((prev) => ({
        ...prev,
        staff: prev.staff.filter((member) => member.id !== id),
      }));
    },
    [refreshStaff],
  );

  const toggleStaffStatus = useCallback(
    async (id: string) => {
      const current = state.staff.find((member) => member.id === id);
      if (!current) return;
      const nextStatus: StaffMember["status"] =
        current.status === "active"
          ? "break"
          : current.status === "break"
            ? "off"
            : "active";

      setState((prev) => ({
        ...prev,
        staff: prev.staff.map((member) =>
          member.id === id ? { ...member, status: nextStatus } : member,
        ),
      }));

      if (dataMode !== "supabase") return;
      try {
        await setStaffStatusRemote(id, nextStatus);
      } catch (error) {
        reportDbError(error);
        await refreshStaff();
      }
    },
    [state.staff, refreshStaff],
  );

  const addReview = useCallback(
    async (review: Omit<Review, "id" | "createdAt">) => {
      if (dataMode === "supabase") {
        try {
          await insertReviewRemote({
            name: review.name,
            rating: review.rating,
            comment: review.comment,
            orderId: review.orderId,
          });
          await refreshReviews();
          return;
        } catch (error) {
          reportDbError(error);
          return;
        }
      }

      setState((prev) => ({
        ...prev,
        reviews: [
          {
            ...review,
            id: `review-${Date.now()}`,
            createdAt: Date.now(),
          },
          ...prev.reviews,
        ],
      }));
    },
    [refreshReviews],
  );

  const deleteReview = useCallback(
    async (reviewId: string) => {
      setState((prev) => ({
        ...prev,
        reviews: prev.reviews.filter((review) => review.id !== reviewId),
      }));

      if (dataMode !== "supabase") return;
      try {
        await deleteReviewRemote(reviewId);
      } catch (error) {
        reportDbError(error);
        await refreshReviews();
      }
    },
    [refreshReviews],
  );

  const resetDemo = useCallback(() => {
    clearRecoveredOrder();
    clearCheckoutIdempotencyKey();
    if (dataMode === "supabase") {
      setState((prev) => ({
        ...prev,
        cart: [],
        activeOrderId: null,
        customer: {
          name: "",
          phone: "",
          serviceType: "delivery",
          address: "",
          addressNotes: "",
        },
      }));
      return;
    }
    setState((prev) => ({ ...createInitialState(), role: prev.role }));
  }, [clearRecoveredOrder]);

  const productById = useCallback(
    (id: string) => state.products.find((product) => product.id === id),
    [state.products],
  );

  const activeOrder = useMemo(
    () => {
      const order = state.orders.find(
        (item) => item.id === state.activeOrderId,
      );
      if (
        !order ||
        !isWhatsappConfirmationVerified({
          confirmedAt: order.whatsappConfirmedAt,
          confirmedBy: order.whatsappConfirmedBy,
        })
      ) {
        return undefined;
      }
      return order;
    },
    [state.orders, state.activeOrderId],
  );
  const pendingOrder = useMemo(() => {
    if (!recoveredOrder) return undefined;
    const live = state.orders.find((item) => item.id === recoveredOrder.id);
    const current = live ?? recoveredOrder;
    return isRecoverablePendingOrder(current) ? current : undefined;
  }, [state.orders, recoveredOrder]);
  const canConfirmOrderWhatsApp = canConfirmWhatsapp(
    dataMode === "supabase" ? staffSession?.role : state.role,
  );

  const value = useMemo<AppContextValue>(
    () => ({
      state,
      ready,
      storeInfo,
      updateStoreInfo,
      staffSession,
      canConfirmOrderWhatsApp,
      fetchStaffAccountProfiles,
      customerSession,
      authBusy,
      authOpen,
      openAuth,
      closeAuth,
      authenticate,
      signIn,
      signOut,
      signInCustomer,
      signUpCustomer,
      signOutCustomer,
      requestPasswordReset,
      updatePassword,
      productById,
      activeOrder,
      pendingOrder,
      cartItems: cartCount(state.cart),
      setRole,
      setTheme,
      trackOrder,
      clearTrackingRequest,
      setServiceMode,
      addToCart,
      setCartQuantity,
      setCartLineNotes,
      removeCartLine,
      clearCart,
      replaceCart,
      placeOrder,
      placeTableOrder,
      releaseTable,
      payTable,
      payOrder,
      confirmOrderWhatsApp,
      reopenTable,
      updateOrderStatus,
      saveProduct,
      uploadProductImage,
      deleteProduct,
      cancelPendingOrder,
      toggleProductAvailability,
      addStaffMember,
      updateStaffMember,
      removeStaffMember,
      toggleStaffStatus,
      addReview,
      deleteReview,
      resetDemo,
      refreshData,
    }),
    [
      state,
      ready,
      storeInfo,
      updateStoreInfo,
      staffSession,
      canConfirmOrderWhatsApp,
      fetchStaffAccountProfiles,
      customerSession,
      authBusy,
      authOpen,
      openAuth,
      closeAuth,
      authenticate,
      signIn,
      signOut,
      signInCustomer,
      signUpCustomer,
      signOutCustomer,
      requestPasswordReset,
      updatePassword,
      productById,
      activeOrder,
      pendingOrder,
      setRole,
      setTheme,
      trackOrder,
      clearTrackingRequest,
      setServiceMode,
      addToCart,
      setCartQuantity,
      setCartLineNotes,
      removeCartLine,
      clearCart,
      replaceCart,
      placeOrder,
      placeTableOrder,
      releaseTable,
      payTable,
      payOrder,
      confirmOrderWhatsApp,
      reopenTable,
      updateOrderStatus,
      saveProduct,
      uploadProductImage,
      deleteProduct,
      cancelPendingOrder,
      toggleProductAvailability,
      addStaffMember,
      updateStaffMember,
      removeStaffMember,
      toggleStaffStatus,
      addReview,
      deleteReview,
      resetDemo,
      refreshData,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used inside AppProvider");
  return context;
}
