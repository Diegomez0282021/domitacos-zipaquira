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
  createSeedOrdersForBranch,
  createSeedProductsForBranch,
  createSeedReviewsForBranch,
  createSeedStaffForBranch,
  DEFAULT_BRANCH_ID,
  DELIVERY_FEE,
  NORTH_BRANCH_ID,
  seedBranches,
  seedBranchNews,
  seedReviews,
  STORE,
  tableZone,
} from "./data";
import type {
  AppState,
  Branch,
  BranchNews,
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
import { deliveryScheduleError } from "./lib/deliverySchedule";
import {
  canConfirmWhatsapp,
  isWhatsappConfirmationVerified,
} from "./lib/whatsappConfirmation";
import { shouldAutoStartMeseroShift } from "./lib/staffManagement";
import {
  isSharedProduct,
  mergeSharedProductIntoBranch,
  reconcileSharedMenu,
} from "./lib/sharedMenu";
import {
  clearCheckoutIdempotencyKey,
  createIdempotencyKey,
  isValidIdempotencyKey,
} from "./lib/orderIdempotency";
import { orderStatusTransitionAllowed } from "./lib/orderStatusMachine";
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
  deleteBranchNewsRemote,
  deleteProductRemote,
  deleteReviewRemote,
  ensureClientSession,
  fetchBranches,
  fetchBranchNews,
  fetchBusinessSettings,
  fetchOrders,
  fetchProducts,
  fetchReviews,
  fetchStaffAccountProfilesRemote,
  fetchStaff,
  getCustomerSession,
  getPendingOrderRemote,
  getStaffSession,
  insertBranchNewsRemote,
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
  resetPasswordWithRecoveryCodeRemote,
  roleCanAccess,
  setProductAvailabilityRemote,
  setStaffStatusRemote,
  startMeseroShiftRemote,
  signInCustomerRemote,
  signInStaff,
  signInUnifiedRemote,
  signOutStaff,
  signUpCustomerRemote,
  updateBranchNewsRemote,
  updateBranchRemote,
  createBranchRemote,
  updateOrderStatusRemote,
  updateStaffMemberRemote,
  updatePasswordRemote,
  uploadBranchNewsImageRemote,
  uploadProductImageRemote,
  upsertProductRemote,
  type CustomerSession,
  type OrderStatusUpdateResult,
  type StaffSession,
} from "./db/api";

const STORAGE_KEY = "domitacos-demo-v2";
const UI_STORAGE_KEY = "domitacos-ui-v1";
const STORE_INFO_KEY = "domitacos-store-v1";
const BRANCH_STORAGE_KEY = "domitacos-branch-v1";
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
  /** Cómo llegó el código de recuperación: EmailJS (código) o respaldo Supabase (enlace). */
  recoveryFlow?: "code" | "link";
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
  activeBranch: Branch | undefined;
  branchConfirmed: boolean;
  canSwitchBranch: boolean;
  switchBranch: (branchId: string) => Promise<void>;
  chooseBranch: (branchId: string) => Promise<void>;
  updateBranch: (branch: Branch) => Promise<void>;
  createBranch: (branch: Branch) => Promise<void>;
  addBranchNews: (
    news: Omit<BranchNews, "id" | "publishedAt">,
    branchIds?: string[],
  ) => Promise<void>;
  updateBranchNews: (news: BranchNews) => Promise<void>;
  uploadBranchNewsImage: (branchId: string, file: File) => Promise<string>;
  deleteBranchNews: (id: string) => Promise<void>;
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
  completePasswordResetWithCode: (
    email: string,
    code: string,
    password: string,
  ) => Promise<SignInResult>;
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

// ── Sucursal activa ─────────────────────────────────────────────────────────

interface BranchPreference {
  branchId: string;
  confirmed: boolean;
}

function loadBranchPreference(): BranchPreference | null {
  try {
    const saved = window.localStorage.getItem(BRANCH_STORAGE_KEY);
    if (!saved) return null;
    const parsed = JSON.parse(saved) as Partial<BranchPreference>;
    if (typeof parsed.branchId !== "string" || !parsed.branchId.trim()) {
      return null;
    }
    return {
      branchId: parsed.branchId,
      confirmed: parsed.confirmed === true,
    };
  } catch {
    return null;
  }
}

function saveBranchPreference(branchId: string, confirmed: boolean): void {
  try {
    window.localStorage.setItem(
      BRANCH_STORAGE_KEY,
      JSON.stringify({ branchId, confirmed } satisfies BranchPreference),
    );
  } catch {
    // La preferencia es una comodidad; no bloquea la operación.
  }
}

/**
 * Roles operativos que siempre trabajan en la sucursal asignada por el admin.
 * No pueden cambiar de sede desde la interfaz ni mediante switchBranch().
 */
function isBranchLockedRole(role: Role | null | undefined): boolean {
  return role === "kitchen" || role === "mesero";
}

function resolveBranchForSession(
  session: StaffSession | null,
  branches: Branch[],
  preference: BranchPreference | null,
): string {
  const list = branches.length ? branches : seedBranches;
  const active = list.filter((branch) => branch.isActive);
  const selectable = active.length ? active : list;
  // 1. Taquero/cocina y mesero quedan fijados a la sucursal que les asignó
  //    el administrador; nunca usan una preferencia vieja del navegador.
  if (session && isBranchLockedRole(session.role)) {
    if (
      session.branchId &&
      selectable.some((branch) => branch.id === session.branchId)
    ) {
      return session.branchId;
    }
    return selectable[0]?.id ?? list[0]?.id ?? DEFAULT_BRANCH_ID;
  }
  // 2. Preferencia guardada por el usuario (cliente, admin, superadmin, domiciliario).
  if (
    preference &&
    selectable.some((branch) => branch.id === preference.branchId)
  ) {
    return preference.branchId;
  }
  // 3. Sucursal asignada en la credencial del integrante (por defecto al entrar).
  if (
    session &&
    session.branchId &&
    selectable.some((branch) => branch.id === session.branchId)
  ) {
    return session.branchId;
  }
  // 4. Primera sucursal activa.
  return selectable[0]?.id ?? list[0]?.id ?? DEFAULT_BRANCH_ID;
}

function branchDeliveryFee(branchId: string): number {
  return (
    seedBranches.find((branch) => branch.id === branchId)?.deliveryFee ??
    DELIVERY_FEE
  );
}

function orderMatchesBranch(order: Order, branchId: string): boolean {
  return !order.branchId || order.branchId === branchId;
}

function productMatchesBranch(product: Product, branchId: string): boolean {
  return !product.branchId || product.branchId === branchId;
}

function normalizeLocalOrders(orders: Order[], branchId: string): Order[] {
  const deliveryFee = branchDeliveryFee(branchId);
  return orders.map((order) => {
    const status =
      order.status === "preparing" ? ("pending" as const) : order.status;
    const fee = order.serviceType === "dine_in" ? 0 : deliveryFee;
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
      branchId: branchId,
      status,
      deliveryFee: fee,
      paidAt,
      total: order.subtotal + fee + tip,
    };
  });
}

// ── Estado local (modo localStorage) ────────────────────────────────────────

interface LocalBranchData {
  products: Product[];
  orders: Order[];
  staff: StaffMember[];
  reviews: Review[];
}

interface LocalStoreDoc {
  version: 2;
  branches: Branch[];
  branchNews: BranchNews[];
  activeBranchId: string;
  branchConfirmed: boolean;
  branchesData: Record<string, LocalBranchData>;
  cart: CartLine[];
  customer: CustomerDetails;
  activeOrderId: string | null;
  trackingRequested: boolean;
  role: Role;
  theme: Theme;
}

interface LocalBoot {
  state: AppState;
  branchesData: Record<string, LocalBranchData>;
  branchConfirmed: boolean;
}

function seedLocalBranchData(branchId: string): LocalBranchData {
  return {
    products: createSeedProductsForBranch(branchId),
    orders: createSeedOrdersForBranch(branchId),
    staff: createSeedStaffForBranch(branchId),
    reviews: createSeedReviewsForBranch(branchId),
  };
}

function reconcileLocalBranchesData(
  branchesData: Record<string, LocalBranchData>,
): Record<string, LocalBranchData> {
  const productsByBranch = Object.fromEntries(
    Object.entries(branchesData).map(([id, data]) => [id, data.products ?? []]),
  );
  const reconciled = reconcileSharedMenu(productsByBranch, DEFAULT_BRANCH_ID);
  return Object.fromEntries(
    Object.entries(branchesData).map(([id, data]) => [
      id,
      {
        ...data,
        products: reconciled[id] ?? data.products ?? [],
      },
    ]),
  );
}

function normalizeLocalBranchNames(branches: Branch[]): Branch[] {
  const mainSeed = seedBranches.find((branch) => branch.id === DEFAULT_BRANCH_ID);
  const northSeed = seedBranches.find((branch) => branch.id === NORTH_BRANCH_ID);
  const legacyMainName =
    /^(DomiTacos\s+Zipaquir[áa]\s+Centro|DomiTacos\s+Sede\s+Principal)$/i;
  const legacyNorthName = /^DomiTacos\s+Zipaquir[áa]\s+Norte$/i;
  return branches.map((branch) => {
    const address = branch.address.trim().toLowerCase();
    const isMainByAddress =
      address.startsWith("calle 4 # 6-12") ||
      address.startsWith("cra. 10a #506");
    const isNorthByAddress =
      address.startsWith("carrera 9 # 12-40") ||
      address.startsWith("calle 3d # 13-12");
    if (
      mainSeed &&
      (branch.id === DEFAULT_BRANCH_ID || isMainByAddress) &&
      (legacyMainName.test(branch.name.trim()) ||
        address.startsWith("calle 4 # 6-12"))
    ) {
      return {
        ...branch,
        name: mainSeed.name,
        address: mainSeed.address,
        city: mainSeed.city,
        phone: mainSeed.phone,
        hours: mainSeed.hours,
      };
    }
    if (
      northSeed &&
      (branch.id === NORTH_BRANCH_ID || isNorthByAddress) &&
      (legacyNorthName.test(branch.name.trim()) ||
        address.startsWith("carrera 9 # 12-40"))
    ) {
      return {
        ...branch,
        name: northSeed.name,
        address: northSeed.address,
        city: northSeed.city,
        phone: northSeed.phone,
        hours: northSeed.hours,
      };
    }
    return branch;
  });
}

function createLocalDoc(
  branchId: string,
  branchConfirmed: boolean,
): LocalStoreDoc {
  const initial = createInitialState(branchId);
  return {
    version: 2,
    branches: seedBranches,
    branchNews: seedBranchNews,
    activeBranchId: branchId,
    branchConfirmed,
    branchesData: {
      [DEFAULT_BRANCH_ID]: seedLocalBranchData(DEFAULT_BRANCH_ID),
      [NORTH_BRANCH_ID]: seedLocalBranchData(NORTH_BRANCH_ID),
    },
    cart: initial.cart,
    customer: initial.customer,
    activeOrderId: initial.activeOrderId,
    trackingRequested: initial.trackingRequested,
    role: initial.role,
    theme: initial.theme,
  };
}

function stateFromLocalDoc(doc: LocalStoreDoc): AppState {
  const branchId = doc.activeBranchId;
  const data = doc.branchesData[branchId] ?? seedLocalBranchData(branchId);
  return {
    products: data.products,
    orders: data.orders,
    cart: doc.cart,
    customer: doc.customer,
    activeOrderId: doc.activeOrderId,
    trackingRequested: doc.trackingRequested,
    role: doc.role,
    theme: doc.theme,
    staff: data.staff,
    reviews: data.reviews,
    branches: doc.branches?.length ? doc.branches : seedBranches,
    branchNews: Array.isArray(doc.branchNews) ? doc.branchNews : seedBranchNews,
    activeBranchId: branchId,
  };
}

function loadLocalBoot(): LocalBoot {
  const preference = loadBranchPreference();
  let doc: LocalStoreDoc | null = null;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<LocalStoreDoc> &
        Partial<AppState> & { products?: Product[] };
      if (
        parsed &&
        "version" in parsed &&
        parsed.version === 2 &&
        parsed.branchesData &&
        typeof parsed.branchesData === "object"
      ) {
        const storedDoc = parsed as LocalStoreDoc;
        const branches = storedDoc.branches?.length
          ? storedDoc.branches
          : seedBranches;
        const fallbackBranch = resolveBranchForSession(
          null,
          branches,
          preference,
        );
        const activeBranchId = branches.some(
          (branch) => branch.id === storedDoc.activeBranchId,
        )
          ? storedDoc.activeBranchId
          : fallbackBranch;
        doc = {
          ...storedDoc,
          branches,
          branchNews: Array.isArray(storedDoc.branchNews)
            ? storedDoc.branchNews
            : seedBranchNews,
          activeBranchId,
          branchConfirmed:
            preference?.confirmed ?? storedDoc.branchConfirmed === true,
          branchesData: Object.fromEntries(
            Object.entries(storedDoc.branchesData).map(([id, data]) => [
              id,
              {
                ...data,
                orders: normalizeLocalOrders(data.orders ?? [], id),
              },
            ]),
          ),
        };
      } else if (
        parsed &&
        Array.isArray(parsed.products) &&
        Array.isArray(parsed.orders) &&
        Array.isArray(parsed.staff) &&
        parsed.customer?.serviceType
      ) {
        const legacy = parsed as AppState;
        const legacyBranchId = DEFAULT_BRANCH_ID;
        doc = {
          version: 2,
          branches: seedBranches,
          branchNews: seedBranchNews,
          activeBranchId: legacyBranchId,
          branchConfirmed: preference?.confirmed ?? false,
          branchesData: {
            [legacyBranchId]: {
              products: legacy.products,
              orders: normalizeLocalOrders(legacy.orders, legacyBranchId),
              staff: legacy.staff,
              reviews: Array.isArray(legacy.reviews)
                ? legacy.reviews
                : seedReviews,
            },
            [NORTH_BRANCH_ID]: seedLocalBranchData(NORTH_BRANCH_ID),
          },
          cart: legacy.cart ?? [],
          customer: legacy.customer,
          activeOrderId: legacy.activeOrderId ?? null,
          trackingRequested: legacy.trackingRequested === true,
          role: legacy.role ?? "client",
          theme: legacy.theme === "dark" ? "dark" : "light",
        };
      }
    }
  } catch {
    // A fresh demo state is safer than a broken local copy.
  }

  if (doc) {
    doc = {
      ...doc,
      branches: normalizeLocalBranchNames(
        doc.branches?.length ? doc.branches : seedBranches,
      ),
      branchesData: reconcileLocalBranchesData(doc.branchesData),
    };
  }

  const branches = doc?.branches ?? seedBranches;
  const activeBranchId = resolveBranchForSession(null, branches, preference);
  if (doc) {
    const storedDoc = doc;
    if (
      !storedDoc.branchesData[activeBranchId] ||
      !branches.some((branch) => branch.id === storedDoc.activeBranchId)
    ) {
      doc = {
        ...storedDoc,
        activeBranchId,
        branchesData: {
          ...storedDoc.branchesData,
          [activeBranchId]:
            storedDoc.branchesData[activeBranchId] ??
            seedLocalBranchData(activeBranchId),
        },
      };
    } else if (preference) {
      doc = { ...storedDoc, activeBranchId };
    }
    doc = { ...doc, branchConfirmed: doc.branchConfirmed };
    const state = stateFromLocalDoc(doc);
    return {
      state,
      branchesData: doc.branchesData,
      branchConfirmed: doc.branchConfirmed,
    };
  }

  const fresh = createLocalDoc(activeBranchId, preference?.confirmed ?? false);
  return {
    state: stateFromLocalDoc(fresh),
    branchesData: fresh.branchesData,
    branchConfirmed: fresh.branchConfirmed,
  };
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
    branches: seedBranches,
    branchNews: seedBranchNews,
    activeBranchId: DEFAULT_BRANCH_ID,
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

// ── Provider ────────────────────────────────────────────────────────────────

export function AppProvider({ children }: { children: ReactNode }) {
  const bootRef = useRef<LocalBoot | null>(null);
  const [state, setState] = useState<AppState>(() => {
    if (dataMode === "supabase") return loadUiState();
    const boot = loadLocalBoot();
    bootRef.current = boot;
    return boot.state;
  });
  const stateRef = useRef(state);
  stateRef.current = state;
  const activeBranchRef = useRef(state.activeBranchId);
  activeBranchRef.current = state.activeBranchId;
  const [branchConfirmed, setBranchConfirmed] = useState<boolean>(() => {
    if (dataMode === "supabase") {
      return loadBranchPreference()?.confirmed ?? false;
    }
    return bootRef.current?.branchConfirmed ?? false;
  });
  const [ready, setReady] = useState(dataMode === "local");
  const [staffSession, setStaffSession] = useState<StaffSession | null>(null);
  const [customerSession, setCustomerSession] = useState<CustomerSession | null>(
    null,
  );
  const [legacyStoreInfo, setLegacyStoreInfo] =
    useState<StoreInfo>(loadStoreInfo);
  const activeBranch = useMemo(() => {
    const list = state.branches?.length ? state.branches : seedBranches;
    return (
      list.find((branch) => branch.id === state.activeBranchId) ??
      list.find((branch) => branch.isActive) ??
      list[0]
    );
  }, [state.branches, state.activeBranchId]);
  const storeInfo = useMemo<StoreInfo>(() => {
    if (!activeBranch) return legacyStoreInfo;
    return {
      name: activeBranch.name,
      address: activeBranch.address,
      city: activeBranch.city,
      phone: activeBranch.phone,
      hours: activeBranch.hours,
      deliveryFee: activeBranch.deliveryFee,
    };
  }, [activeBranch, legacyStoreInfo]);
  // Taquero/cocina y mesero operan solo en la sede asignada; cliente,
  // domiciliario, admin y superadmin pueden consultar/cambiar de sede.
  const activeRole = dataMode === "supabase" ? (staffSession?.role ?? state.role) : state.role;
  const canSwitchBranch = !isBranchLockedRole(activeRole);
  const [authOpen, setAuthOpen] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const hydrated = useRef(false);
  const [recoveredOrder, setRecoveredOrder] = useState<Order | null>(null);
  const recoveredOrderRef = useRef<Order | null>(null);
  const recoveryRequestRef = useRef(0);
  // En modo local no hay restricción única en Postgres: recordamos los
  // pedidos ya creados por clave para que un doble clic no los duplique.
  const localIdempotencyRef = useRef<Map<string, Order>>(new Map());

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
  const syncPendingOrder = useCallback(
    async (branchId = activeBranchRef.current) => {
      if (dataMode !== "supabase") return;
      const requestId = ++recoveryRequestRef.current;
      try {
        const pending = await getPendingOrderRemote(branchId);
        if (requestId !== recoveryRequestRef.current) return;
        if (activeBranchRef.current !== branchId) return;
        const next =
          pending &&
          (pending.branchId ?? branchId) === branchId &&
          isRecoverablePendingOrder(pending)
            ? pending
            : null;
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
    },
    [storeRecoveredOrder],
  );

  // Persistencia: en local se guarda el documento multi-sucursal; en Supabase
  // solo la interfaz del navegador.
  useEffect(() => {
    // En Supabase esperamos a que termine la hidratación para no pisar la
    // preferencia de sucursal del usuario con el estado inicial.
    if (dataMode !== "local" && !ready) return;
    try {
      if (dataMode === "local") {
        const branchesData: Record<string, LocalBranchData> = {
          ...(bootRef.current?.branchesData ?? {}),
          [state.activeBranchId]: {
            products: state.products,
            orders: state.orders,
            staff: state.staff,
            reviews: state.reviews,
          },
        };
        const doc: LocalStoreDoc = {
          version: 2,
          branches: state.branches,
          branchNews: state.branchNews,
          activeBranchId: state.activeBranchId,
          branchConfirmed,
          branchesData,
          cart: state.cart,
          customer: state.customer,
          activeOrderId: state.activeOrderId,
          trackingRequested: state.trackingRequested,
          role: state.role,
          theme: state.theme,
        };
        bootRef.current = { state, branchesData, branchConfirmed };
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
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
      const currentRole =
        dataMode === "supabase" ? (staffSession?.role ?? state.role) : state.role;
      if (!isBranchLockedRole(currentRole)) {
        saveBranchPreference(state.activeBranchId, branchConfirmed);
      }
    } catch {
      // Persistence is a convenience; the prototype still works without it.
    }
  }, [state, branchConfirmed, ready, staffSession]);

  const refreshProducts = useCallback(
    async (branchId = activeBranchRef.current) => {
      if (dataMode !== "supabase") return;
      try {
        const products = await fetchProducts(branchId);
        if (activeBranchRef.current !== branchId) return;
        setState((prev) => ({ ...prev, products }));
      } catch (error) {
        reportDbError(error);
      }
    },
    [],
  );

  const refreshOrders = useCallback(
    async (branchId = activeBranchRef.current): Promise<Order[] | null> => {
      if (dataMode !== "supabase") return null;
      const ordersPromise = fetchOrders(branchId);
      const recoveryPromise = staffSession
        ? Promise.resolve()
        : syncPendingOrder(branchId);
      try {
        const orders = await ordersPromise;
        await recoveryPromise;
        if (activeBranchRef.current !== branchId) return null;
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
    },
    [staffSession, syncPendingOrder],
  );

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

  const refreshStaff = useCallback(
    async (branchId = activeBranchRef.current) => {
      if (dataMode !== "supabase") return;
      try {
        const staff = await fetchStaff(branchId);
        if (activeBranchRef.current !== branchId) return;
        setState((prev) => ({ ...prev, staff }));
      } catch (error) {
        reportDbError(error);
      }
    },
    [],
  );

  const refreshReviews = useCallback(
    async (branchId = activeBranchRef.current) => {
      if (dataMode !== "supabase") return;
      try {
        const reviews = await fetchReviews(branchId);
        if (activeBranchRef.current !== branchId) return;
        setState((prev) => ({ ...prev, reviews }));
      } catch (error) {
        reportDbError(error);
      }
    },
    [],
  );

  const refreshBranches = useCallback(async () => {
    if (dataMode !== "supabase") return;
    try {
      const branches = await fetchBranches();
      if (branches.length) {
        setState((prev) => ({ ...prev, branches }));
      }
    } catch (error) {
      reportDbError(error);
    }
  }, []);

  const refreshBranchNews = useCallback(async () => {
    if (dataMode !== "supabase") return;
    try {
      const branchNews = await fetchBranchNews();
      setState((prev) => ({ ...prev, branchNews }));
    } catch (error) {
      reportDbError(error);
    }
  }, []);

  const refreshData = useCallback(async () => {
    if (dataMode !== "supabase") return;
    const branchId = activeBranchRef.current;
    const session = staffSession ?? (await getStaffSession());
    if (session && !staffSession) setStaffSession(session);
    const [products, reviews, orders, staff] = await Promise.all([
      fetchProducts(branchId),
      fetchReviews(branchId),
      fetchOrders(branchId),
      session ? fetchStaff(branchId) : Promise.resolve([] as StaffMember[]),
      session ? Promise.resolve() : syncPendingOrder(branchId),
    ]);
    if (activeBranchRef.current !== branchId) return;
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
        } else {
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

        const rawBranches = await fetchBranches().catch(() => [] as Branch[]);
        const branches = rawBranches.length ? rawBranches : seedBranches;
        const branchNews = await fetchBranchNews().catch(
          () => seedBranchNews,
        );
        const preference = loadBranchPreference();
        const branchId = resolveBranchForSession(session, branches, preference);
        const confirmed = Boolean(session) || (preference?.confirmed ?? false);
        activeBranchRef.current = branchId;
        setBranchConfirmed(confirmed);

        const settings = await fetchBusinessSettings().catch(() => null);
        if (settings) {
          setLegacyStoreInfo((prev) => ({
            ...prev,
            name: settings.name || prev.name,
            address: settings.address || prev.address,
            phone: settings.phone || prev.phone,
            hours: settings.hours || prev.hours,
          }));
        }

        const [products, reviews, orders, staff] = await Promise.all([
          fetchProducts(branchId),
          fetchReviews(branchId),
          fetchOrders(branchId),
          session ? fetchStaff(branchId) : Promise.resolve([] as StaffMember[]),
          session ? Promise.resolve() : syncPendingOrder(branchId),
        ]);
        // Limpieza oportunista de pedidos expirados; si falla, no bloquea.
        void cleanupExpiredOrdersRemote();

        if (activeBranchRef.current !== branchId) return;
        setState((prev) => {
          const mergedOrders = mergeRecoveredOrder(
            orders,
            recoveredOrderRef.current,
          );
          // Si el usuario ya pidió algo mientras cargaba, no lo pisamos.
          const pendingRemote = prev.orders.filter(
            (order) =>
              order.branchId === branchId &&
              !mergedOrders.some((item) => item.id === order.id),
          );
          return {
            ...prev,
            branches,
            branchNews,
            activeBranchId: branchId,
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
  }, [syncPendingOrder]);

  // Realtime: cada sede escucha únicamente sus propias filas. Así los cambios
  // de la otra sucursal no disparan consultas ni saturan la app, y los eventos
  // en ráfaga se agrupan para no encadenar recargas.
  useEffect(() => {
    if (dataMode !== "supabase" || !ready || !supabase) return;
    const branchId = state.activeBranchId;
    const branchFilter = `branch_id=eq.${branchId}`;
    const client = supabase;
    const timers = new Map<string, number>();
    const schedule = (key: string, run: () => void, delay = 180) => {
      const previous = timers.get(key);
      if (previous !== undefined) window.clearTimeout(previous);
      timers.set(
        key,
        window.setTimeout(() => {
          timers.delete(key);
          run();
        }, delay),
      );
    };
    const scheduleOrders = () =>
      schedule("orders", () => {
        void refreshOrders(branchId);
      });
    const scheduleProducts = () =>
      schedule("products", () => {
        void refreshProducts(branchId);
      }, 260);
    const scheduleReviews = () =>
      schedule("reviews", () => {
        void refreshReviews(branchId);
      }, 260);
    const scheduleStaff = () =>
      schedule("staff", () => {
        void refreshStaff(branchId);
      }, 260);
    const scheduleBranches = () =>
      schedule("branches", () => {
        void refreshBranches();
      }, 260);
    const scheduleBranchNews = () =>
      schedule("branch_news", () => {
        void refreshBranchNews();
      }, 260);

    const channel = client
      .channel(
        `domitacos-${branchId}-${Math.random().toString(36).slice(2)}`,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: branchFilter,
        },
        scheduleOrders,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "order_items",
          filter: branchFilter,
        },
        scheduleOrders,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "products",
          filter: branchFilter,
        },
        scheduleProducts,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "reviews",
          filter: branchFilter,
        },
        scheduleReviews,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "branches" },
        scheduleBranches,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "branch_news",
          filter: branchFilter,
        },
        scheduleBranchNews,
      );

    // Staff rows are protected by staff-only RLS, so only authenticated team
    // sessions subscribe to roster/status changes.
    if (staffSession) {
      channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "staff",
          filter: branchFilter,
        },
        scheduleStaff,
      );
    }

    channel.subscribe();

    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
      void client.removeChannel(channel);
    };
  }, [
    ready,
    staffSession,
    state.activeBranchId,
    refreshOrders,
    refreshProducts,
    refreshReviews,
    refreshStaff,
    refreshBranches,
    refreshBranchNews,
  ]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (dataMode !== "supabase") return { ok: true };
    setAuthBusy(true);
    try {
      const session = await signInStaff(email, password);
      const branches = stateRef.current.branches.length
        ? stateRef.current.branches
        : seedBranches;
      const branchId = resolveBranchForSession(
        session,
        branches,
        loadBranchPreference(),
      );
      activeBranchRef.current = branchId;
      setCustomerSession(null);
      setStaffSession(session);
      setBranchConfirmed(true);
      if (!isBranchLockedRole(session.role)) {
        saveBranchPreference(branchId, true);
      }
      clearRecoveredOrder();
      clearCheckoutIdempotencyKey();
      setState((prev) => ({
        ...prev,
        role: session.role,
        activeBranchId: branchId,
        ...(prev.activeBranchId !== branchId
          ? {
              cart: [],
              activeOrderId: null,
              trackingRequested: false,
              orders: [],
              products: [],
              reviews: [],
              staff: [],
            }
          : {}),
      }));
      await startMeseroShiftAfterLogin(session);
      const [staff, orders, products, reviews] = await Promise.all([
        fetchStaff(branchId),
        fetchOrders(branchId),
        fetchProducts(branchId),
        fetchReviews(branchId),
      ]);
      if (activeBranchRef.current !== branchId) return { ok: true };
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
      const branchId = activeBranchRef.current;
      await signOutStaff();
      setStaffSession(null);
      setCustomerSession(null);
      clearRecoveredOrder();
      clearCheckoutIdempotencyKey();
      setState((prev) => ({
        ...prev,
        role: "client",
        staff: [],
        orders: [],
        cart: [],
        activeOrderId: null,
        trackingRequested: false,
      }));
      await ensureClientSession();
      const [orders, reviews] = await Promise.all([
        fetchOrders(branchId),
        fetchReviews(branchId),
        syncPendingOrder(branchId),
      ]);
      if (activeBranchRef.current !== branchId) return;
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
      const branchId = activeBranchRef.current;
      setCustomerSession(session);
      setStaffSession(null);
      setAuthOpen(false);
      clearRecoveredOrder();
      clearCheckoutIdempotencyKey();
      try {
        const [orders, products, reviews] = await Promise.all([
          fetchOrders(branchId),
          fetchProducts(branchId),
          fetchReviews(branchId),
          syncPendingOrder(branchId),
        ]);
        if (activeBranchRef.current !== branchId) return;
        const mergedOrders = mergeRecoveredOrder(
          orders,
          recoveredOrderRef.current,
        );
        const active =
          mergedOrders.find(
            (order) =>
              order.status !== "delivered" &&
              orderMatchesBranch(order, branchId),
          ) ?? mergedOrders[0];
        setState((prev) => ({
          ...prev,
          role: "client",
          activeBranchId: branchId,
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

  const updateBranch = useCallback(async (branch: Branch) => {
    const normalized: Branch = {
      ...branch,
      name: branch.name.trim(),
      address: branch.address.trim(),
      city: branch.city.trim(),
      phone: branch.phone.trim(),
      hours: branch.hours.trim(),
      deliveryFee: Math.max(0, Math.round(branch.deliveryFee)),
      sortOrder: Math.round(branch.sortOrder),
    };
    if (dataMode === "supabase") {
      try {
        await updateBranchRemote(normalized);
      } catch (error) {
        reportDbError(error);
        throw error instanceof Error ? error : new Error(messageFrom(error));
      }
    }
    setState((prev) => ({
      ...prev,
      branches: (prev.branches.some((item) => item.id === normalized.id)
        ? prev.branches
        : [...prev.branches, normalized]
      ).map((item) => (item.id === normalized.id ? normalized : item)),
    }));
  }, []);

  const createBranch = useCallback(async (branch: Branch) => {
    const normalized: Branch = {
      ...branch,
      id: branch.id.trim(),
      name: branch.name.trim(),
      address: branch.address.trim(),
      city: branch.city.trim(),
      phone: branch.phone.trim(),
      hours: branch.hours.trim(),
      deliveryFee: Math.max(0, Math.round(branch.deliveryFee)),
      sortOrder: Math.round(branch.sortOrder),
      isActive: Boolean(branch.isActive),
      isNew: Boolean(branch.isNew),
    };
    if (!normalized.id || !normalized.name) {
      throw new Error("La sede necesita un identificador y un nombre.");
    }
    if (dataMode === "supabase") {
      try {
        await createBranchRemote(normalized);
      } catch (error) {
        reportDbError(error);
        throw error instanceof Error ? error : new Error(messageFrom(error));
      }
    }
    setState((prev) => ({
      ...prev,
      branches: prev.branches.some((item) => item.id === normalized.id)
        ? prev.branches.map((item) =>
            item.id === normalized.id ? normalized : item,
          )
        : [...prev.branches, normalized],
    }));
  }, []);

  const switchBranch = useCallback(
    async (branchId: string) => {
      const currentState = stateRef.current;
      const role =
        dataMode === "supabase"
          ? (staffSession?.role ?? currentState.role)
          : currentState.role;
      if (isBranchLockedRole(role)) return;
      const list = currentState.branches?.length
        ? currentState.branches
        : seedBranches;
      const target = list.find((branch) => branch.id === branchId);
      if (!target || !target.isActive) return;

      const alreadyActive = branchId === currentState.activeBranchId;
      activeBranchRef.current = branchId;
      setBranchConfirmed(true);
      saveBranchPreference(branchId, true);
      if (alreadyActive) return;

      clearRecoveredOrder();
      clearCheckoutIdempotencyKey();
      const cleared = {
        activeBranchId: branchId,
        cart: [],
        activeOrderId: null,
        trackingRequested: false,
      };

      if (dataMode !== "supabase") {
        const branchesData = { ...(bootRef.current?.branchesData ?? {}) };
        branchesData[currentState.activeBranchId] = {
          products: currentState.products,
          orders: currentState.orders,
          staff: currentState.staff,
          reviews: currentState.reviews,
        };
        const targetData =
          branchesData[branchId] ?? seedLocalBranchData(branchId);
        branchesData[branchId] = targetData;
        const nextState: AppState = {
          ...currentState,
          ...cleared,
          products: targetData.products,
          orders: targetData.orders,
          staff: targetData.staff,
          reviews: targetData.reviews,
          branches: currentState.branches?.length
            ? currentState.branches
            : seedBranches,
          branchNews: Array.isArray(currentState.branchNews)
            ? currentState.branchNews
            : seedBranchNews,
        };
        stateRef.current = nextState;
        bootRef.current = {
          state: nextState,
          branchesData,
          branchConfirmed: true,
        };
        setState(nextState);
        return;
      }

      setState((prev) => ({
        ...prev,
        ...cleared,
        products: [],
        orders: [],
        staff: [],
        reviews: [],
      }));

      try {
        const session =
          staffSession ?? (await getStaffSession().catch(() => null));
        if (session && !staffSession) setStaffSession(session);
        const [productsResult, reviewsResult, ordersResult, staffResult, , newsResult] =
          await Promise.allSettled([
            fetchProducts(branchId),
            fetchReviews(branchId),
            fetchOrders(branchId),
            session
              ? fetchStaff(branchId)
              : Promise.resolve([] as StaffMember[]),
            session ? Promise.resolve() : syncPendingOrder(branchId),
            fetchBranchNews(),
          ]);

        for (const result of [
          productsResult,
          reviewsResult,
          ordersResult,
          staffResult,
          newsResult,
        ]) {
          if (result.status === "rejected") reportDbError(result.reason);
        }
        if (activeBranchRef.current !== branchId) return;

        const products =
          productsResult.status === "fulfilled" ? productsResult.value : [];
        const reviews =
          reviewsResult.status === "fulfilled" ? reviewsResult.value : [];
        const orders =
          ordersResult.status === "fulfilled" ? ordersResult.value : [];
        const staff =
          staffResult.status === "fulfilled" ? staffResult.value : [];

        setState((prev) =>
          prev.activeBranchId !== branchId
            ? prev
            : {
                ...prev,
                activeBranchId: branchId,
                products,
                reviews,
                staff,
                orders: mergeRecoveredOrder(
                  orders,
                  recoveredOrderRef.current,
                ),
                branchNews:
                  newsResult.status === "fulfilled"
                    ? newsResult.value
                    : prev.branchNews,
              },
        );
      } catch (error) {
        reportDbError(error);
      }
    },
    [clearRecoveredOrder, staffSession, syncPendingOrder],
  );

  const chooseBranch = useCallback(
    async (branchId: string) => {
      await switchBranch(branchId);
    },
    [switchBranch],
  );

  const updateStoreInfo = useCallback(
    async (info: StoreInfo) => {
      const current = stateRef.current;
      const list = current.branches?.length
        ? current.branches
        : seedBranches;
      const target =
        list.find((branch) => branch.id === current.activeBranchId) ??
        activeBranch;
      if (target) {
        await updateBranch({
          ...target,
          name: info.name,
          address: info.address,
          city: info.city,
          phone: info.phone,
          hours: info.hours,
          deliveryFee: info.deliveryFee ?? target.deliveryFee,
        });
        return;
      }
      setLegacyStoreInfo(info);
    },
    [activeBranch, updateBranch],
  );

  const addBranchNews = useCallback(
    async (
      news: Omit<BranchNews, "id" | "publishedAt">,
      branchIds?: string[],
    ) => {
      const publishedAt = Date.now();
      const targetBranchIds = Array.from(
        new Set(
          (branchIds?.length ? branchIds : [news.branchId]).filter(
            (branchId): branchId is string => Boolean(branchId),
          ),
        ),
      );
      if (targetBranchIds.length === 0) targetBranchIds.push(news.branchId);
      if (dataMode === "supabase") {
        try {
          for (const branchId of targetBranchIds) {
            await insertBranchNewsRemote({ ...news, branchId, publishedAt });
          }
          await refreshBranchNews();
        } catch (error) {
          reportDbError(error);
          throw error instanceof Error ? error : new Error(messageFrom(error));
        }
        return;
      }
      const newItems = targetBranchIds.map((branchId, index) => {
        const id =
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `news-${publishedAt}-${index}-${Math.random().toString(36).slice(2, 8)}`;
        return { ...news, branchId, id, publishedAt };
      });
      setState((prev) => ({
        ...prev,
        branchNews: [...newItems, ...prev.branchNews],
      }));
    },
    [refreshBranchNews],
  );

  const updateBranchNews = useCallback(
    async (news: BranchNews) => {
      if (dataMode === "supabase") {
        try {
          await updateBranchNewsRemote(news);
          await refreshBranchNews();
        } catch (error) {
          reportDbError(error);
          throw error instanceof Error ? error : new Error(messageFrom(error));
        }
        return;
      }
      setState((prev) => ({
        ...prev,
        branchNews: prev.branchNews.map((item) =>
          item.id === news.id ? news : item,
        ),
      }));
    },
    [refreshBranchNews],
  );

  const deleteBranchNews = useCallback(
    async (id: string) => {
      if (dataMode === "supabase") {
        try {
          await deleteBranchNewsRemote(id);
          await refreshBranchNews();
        } catch (error) {
          reportDbError(error);
          throw error instanceof Error ? error : new Error(messageFrom(error));
        }
        return;
      }
      setState((prev) => ({
        ...prev,
        branchNews: prev.branchNews.filter((item) => item.id !== id),
      }));
    },
    [refreshBranchNews],
  );

  const uploadBranchNewsImage = useCallback(
    async (branchId: string, file: File) => {
      const prepared = await prepareProductImage(file);
      if (dataMode === "supabase") {
        return uploadBranchNewsImageRemote(
          branchId,
          prepared.blob,
          prepared.extension,
        );
      }
      return blobToDataUrl(prepared.blob);
    },
    [],
  );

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
          const branches = stateRef.current.branches.length
            ? stateRef.current.branches
            : seedBranches;
          const branchId = resolveBranchForSession(
            result.staff,
            branches,
            loadBranchPreference(),
          );
          activeBranchRef.current = branchId;
          setCustomerSession(null);
          setStaffSession(result.staff);
          setBranchConfirmed(true);
          if (!isBranchLockedRole(result.staff.role)) {
            saveBranchPreference(branchId, true);
          }
          setAuthOpen(false);
          clearRecoveredOrder();
          clearCheckoutIdempotencyKey();
          setState((prev) => ({
            ...prev,
            role: result.staff.role,
            activeBranchId: branchId,
            ...(prev.activeBranchId !== branchId
              ? {
                  cart: [],
                  activeOrderId: null,
                  trackingRequested: false,
                  orders: [],
                  products: [],
                  reviews: [],
                  staff: [],
                }
              : {}),
          }));
          await startMeseroShiftAfterLogin(result.staff);
          try {
            const [staff, orders, products, reviews] = await Promise.all([
              fetchStaff(branchId),
              fetchOrders(branchId),
              fetchProducts(branchId),
              fetchReviews(branchId),
            ]);
            if (activeBranchRef.current === branchId) {
              setState((prev) => ({
                ...prev,
                staff,
                orders,
                products,
                reviews,
              }));
            }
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
      const branchId = activeBranchRef.current;
      await signOutStaff();
      setCustomerSession(null);
      setStaffSession(null);
      clearRecoveredOrder();
      clearCheckoutIdempotencyKey();
      setState((prev) => ({
        ...prev,
        role: "client",
        staff: [],
        activeOrderId: null,
        orders: [],
        cart: [],
      }));
      await ensureClientSession();
      const [orders, reviews] = await Promise.all([
        fetchOrders(branchId),
        fetchReviews(branchId),
        syncPendingOrder(branchId),
      ]);
      if (activeBranchRef.current !== branchId) return;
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
        const flow = await requestPasswordResetRemote(email);
        return { ok: true, recoveryFlow: flow };
      } catch (error) {
        return { ok: false, error: messageFrom(error) };
      }
    },
    [],
  );

  const completePasswordResetWithCode = useCallback(
    async (
      email: string,
      code: string,
      password: string,
    ): Promise<SignInResult> => {
      if (dataMode !== "supabase") {
        return {
          ok: false,
          error: "El cambio de contraseña requiere Supabase conectado.",
        };
      }
      try {
        await resetPasswordWithRecoveryCodeRemote(email, code, password);
        setCustomerSession(null);
        setStaffSession(null);
        // La sesión de recuperación se cierra; restauramos la sesión anónima
        // para que la tienda siga funcionando mientras el usuario inicia sesión.
        await ensureClientSession().catch(() => undefined);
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
      return fetchStaffAccountProfilesRemote(activeBranchRef.current);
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
      if (
        !product ||
        !product.available ||
        !productMatchesBranch(product, prev.activeBranchId)
      ) {
        return prev;
      }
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
        const product = prev.products.find((item) => item.id === productId);
        if (
          !product ||
          !product.available ||
          !productMatchesBranch(product, prev.activeBranchId)
        ) {
          return prev;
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
              (product) =>
                product.id === line.productId &&
                product.available &&
                productMatchesBranch(product, prev.activeBranchId),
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
      const branchId = activeBranchRef.current;
      const key = idempotencyKey?.trim() || createIdempotencyKey();
      if (dataMode !== "supabase" && isValidIdempotencyKey(key)) {
        const existingOrder = localIdempotencyRef.current.get(key);
        if (existingOrder) return existingOrder;
      }
      if (!state.cart.length) return null;

      // Los pedidos a domicilio solo se pueden crear dentro del horario de
      // la sucursal activa; los pedidos en mesa no se ven afectados.
      const dineIn = customer.serviceType === "dine_in";
      if (!dineIn) {
        const activeBranchData = state.branches.find(
          (branch) => branch.id === state.activeBranchId,
        );
        const scheduleError = deliveryScheduleError(
          activeBranchData?.hours ?? "",
        );
        if (scheduleError) {
          throw new Error(scheduleError);
        }
      }

      if (dataMode === "supabase") {
        const tableNumber = dineIn ? (customer.tableNumber ?? 7) : undefined;
        const zone = dineIn ? (customer.tableZone ?? tableZone(tableNumber)) : undefined;
        const tipAmount = Math.max(0, Math.round(tip));
        try {
          const order = await placeOrderRemote({
            branchId,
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
          setState((prev) =>
            prev.activeBranchId !== branchId
              ? prev
              : {
                  ...prev,
                  orders: [
                    order,
                    ...prev.orders.filter((item) => item.id !== order.id),
                  ],
                  cart: [],
                  customer,
                  activeOrderId: order.id,
                },
          );
          return order;
        } catch (error) {
          // El checkout necesita conocer el motivo real para no mostrar una
          // confirmación falsa ni un aviso genérico.
          throw error instanceof Error ? error : new Error(messageFrom(error));
        }
      }

      if (!isValidIdempotencyKey(key)) {
        throw new Error("El pedido requiere una clave de idempotencia válida");
      }

      const items = state.cart
        .map((line) => {
          const product = state.products.find(
            (item) =>
              item.id === line.productId &&
              productMatchesBranch(item, state.activeBranchId),
          );
          if (!product || !product.available) return null;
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
      const activeBranchData = state.branches.find(
        (branch) => branch.id === state.activeBranchId,
      );
      const deliveryFee = dineIn
        ? 0
        : (activeBranchData?.deliveryFee ?? branchDeliveryFee(state.activeBranchId));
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
        branchId: state.activeBranchId,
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

      localIdempotencyRef.current.set(key, order);
      setState((prev) => ({
        ...prev,
        orders: [order, ...prev.orders.filter((item) => item.id !== order.id)],
        cart: [],
        customer,
        activeOrderId: order.id,
      }));
      return order;
    },
    [state.activeBranchId, state.branches, state.cart, state.orders, state.products, storeRecoveredOrder],
  );

  const updateOrderStatus = useCallback(
    async (
      orderId: string,
      status: OrderStatus,
      courier?: string,
    ): Promise<boolean> => {
      const updatedAt = Date.now();
      const branchId = activeBranchRef.current;
      const existing = state.orders.find(
        (order) => order.id === orderId && orderMatchesBranch(order, branchId),
      );
      if (!existing) return false;
      // El domiciliario cobra al confirmar la entrega. En mesa el cobro se
      // registra aparte con payTable, así que no marcamos pagado aquí.
      const autoPaidAt =
        status === "delivered" && courier && !existing?.paidAt
          ? updatedAt
          : undefined;

      if (dataMode !== "supabase") {
        // Modo local/demo: misma validación que update_order_status y el
        // trigger de Postgres para no dejar el pedido en un estado inválido.
        const allowedRoles: Role[] = [
          "admin",
          "superadmin",
          "kitchen",
          "mesero",
          "delivery",
        ];
        if (!allowedRoles.includes(state.role)) return false;
        if (courier && existing.serviceType !== "delivery") return false;
        if (existing.status === status) return true;
        if (
          !orderStatusTransitionAllowed(
            existing.serviceType,
            existing.status,
            status,
            state.role,
          )
        ) {
          return false;
        }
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
        return true;
      }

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
          branchId,
        );
        applyResult(result);
        return true;
      } catch (error) {
        const errorCode = (error as { code?: string } | null)?.code;
        const isVersionConflict = errorCode === "40001";
        const freshOrders = await refreshOrders(branchId);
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
                branchId,
              );
              applyResult(result);
              return true;
            } catch (retryError) {
              reportDbError(retryError);
              await refreshOrders(branchId);
              return false;
            }
          }
        }
        // Compatibilidad con bases donde aún no se aplicó la migración que
        // permite al mesero pasar de pending a delivered directamente:
        // se usan las dos transiciones permitidas (pending -> ready -> delivered).
        if (
          errorCode === "23514" &&
          status === "delivered" &&
          freshOrders
        ) {
          const fresh = freshOrders.find((order) => order.id === orderId);
          if (
            fresh &&
            fresh.serviceType === "dine_in" &&
            (fresh.status === "pending" || fresh.status === "preparing")
          ) {
            try {
              const readyResult = await updateOrderStatusRemote(
                orderId,
                "ready",
                courier,
                undefined,
                fresh.version,
                branchId,
              );
              const deliveredResult = await updateOrderStatusRemote(
                orderId,
                "delivered",
                courier,
                autoPaidAt,
                readyResult.version,
                branchId,
              );
              applyResult(deliveredResult);
              return true;
            } catch (fallbackError) {
              reportDbError(fallbackError);
              await refreshOrders(branchId);
              return false;
            }
          }
        }
        reportDbError(error);
        return false;
      }
    },
    [refreshOrders, state.orders, state.role],
  );

  const confirmOrderWhatsApp = useCallback(
    async (orderId: string) => {
      const role = dataMode === "supabase" ? staffSession?.role : state.role;
      if (!canConfirmWhatsapp(role)) {
        throw new Error("Tu perfil no puede validar pedidos por WhatsApp.");
      }
      const branchId = activeBranchRef.current;
      const localOrder = state.orders.find((order) => order.id === orderId);
      if (localOrder && !orderMatchesBranch(localOrder, branchId)) {
        throw new Error("El pedido pertenece a otra sucursal.");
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
      const branchId = activeBranchRef.current;
      if (input.branchId && input.branchId !== branchId) return null;
      const branchInput: TableOrderInput = { ...input, branchId };

      if (dataMode === "supabase") {
        try {
          const order = await placeTableOrderRemote(branchInput);
          setState((prev) =>
            prev.activeBranchId !== branchId
              ? prev
              : {
                  ...prev,
                  orders: [
                    order,
                    ...prev.orders.filter((item) => item.id !== order.id),
                  ],
                },
          );
          return order;
        } catch (error) {
          reportDbError(error);
          return null;
        }
      }

      const key = input.idempotencyKey?.trim() || createIdempotencyKey();
      if (!isValidIdempotencyKey(key)) return null;
      const existingOrder = localIdempotencyRef.current.get(key);
      if (existingOrder) return existingOrder;

      const items = input.items
        .filter((line) => line.quantity > 0)
        .map((line) => {
          const product = state.products.find(
            (item) =>
              item.id === line.productId &&
              productMatchesBranch(item, state.activeBranchId),
          );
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
        branchId: state.activeBranchId,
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

      localIdempotencyRef.current.set(key, order);
      setState((prev) => ({
        ...prev,
        orders: [order, ...prev.orders.filter((item) => item.id !== order.id)],
      }));
      return order;
    },
    [state.activeBranchId, state.orders, state.products],
  );

  const payTable = useCallback(
    async (tableNumber: number, method: PaymentMethod): Promise<number> => {
      const branchId = activeBranchRef.current;
      const pending = state.orders.filter(
        (order) =>
          orderMatchesBranch(order, branchId) &&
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
          orderMatchesBranch(order, branchId) &&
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
        const amount = await payTableRemote(tableNumber, method, branchId);
        void refreshOrders(branchId);
        return amount || expected;
      } catch (error) {
        reportDbError(error);
        await refreshOrders(branchId);
        return 0;
      }
    },
    [state.orders, refreshOrders],
  );

  const payOrder = useCallback(
    async (orderId: string, method: PaymentMethod): Promise<number> => {
      const branchId = activeBranchRef.current;
      const order = state.orders.find(
        (item) =>
          item.id === orderId && orderMatchesBranch(item, branchId),
      );
      if (!order || order.paidAt) return 0;

      const paidAt = Date.now();
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((item) =>
          item.id === orderId && orderMatchesBranch(item, branchId)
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
        const amount = await payOrderRemote(orderId, method, branchId);
        void refreshOrders(branchId);
        return amount || order.total;
      } catch (error) {
        reportDbError(error);
        await refreshOrders(branchId);
        return 0;
      }
    },
    [state.orders, refreshOrders],
  );

  const reopenTable = useCallback(
    async (tableNumber: number): Promise<boolean> => {
      const branchId = activeBranchRef.current;
      const hasPaid = state.orders.some(
        (order) =>
          orderMatchesBranch(order, branchId) &&
          order.serviceType === "dine_in" &&
          order.tableNumber === tableNumber &&
          !order.tableReleasedAt &&
          order.paidAt,
      );
      if (!hasPaid) return false;

      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((order) =>
          orderMatchesBranch(order, branchId) &&
          order.serviceType === "dine_in" &&
          order.tableNumber === tableNumber &&
          !order.tableReleasedAt
            ? { ...order, paidAt: undefined }
            : order,
        ),
      }));

      if (dataMode !== "supabase") return true;

      try {
        const ok = await reopenTableRemote(tableNumber, branchId);
        void refreshOrders(branchId);
        return ok;
      } catch (error) {
        reportDbError(error);
        await refreshOrders(branchId);
        return false;
      }
    },
    [state.orders, refreshOrders],
  );

  const releaseTable = useCallback(
    async (tableNumber: number): Promise<boolean> => {
      const branchId = activeBranchRef.current;
      const tableOrders = state.orders.filter(
        (order) =>
          orderMatchesBranch(order, branchId) &&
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
          orderMatchesBranch(order, branchId) &&
          order.serviceType === "dine_in" &&
          order.tableNumber === tableNumber &&
          !order.tableReleasedAt
            ? { ...order, tableReleasedAt: releasedAt }
            : order,
        ),
      }));

      if (dataMode !== "supabase") return true;

      try {
        const ok = await releaseTableRemote(tableNumber, branchId);
        void refreshOrders(branchId);
        return ok;
      } catch (error) {
        reportDbError(error);
        await refreshOrders(branchId);
        return false;
      }
    },
    [state.orders, refreshOrders],
  );

  const saveProduct = useCallback(
    async (product: Product) => {
      const branchId = activeBranchRef.current;
      const previousProduct = stateRef.current.products.find(
        (item) => item.id === product.id,
      );
      const gallery = product.images?.filter((image) =>
        Boolean(image.url?.trim()),
      );
      const normalized: Product = {
        ...product,
        branchId,
        isShared: isSharedProduct(product),
        ...(gallery && gallery.length > 0
          ? { image: gallery[0].url, images: gallery }
          : { images: gallery }),
      };

      if (dataMode !== "supabase") {
        const boot = bootRef.current;
        if (boot) {
          const branchesData = { ...boot.branchesData };
          for (const id of Object.keys(branchesData)) {
            if (id === branchId) continue;
            const data = branchesData[id];
            if (!data) continue;
            if (isSharedProduct(normalized)) {
              branchesData[id] = {
                ...data,
                products: mergeSharedProductIntoBranch(
                  data.products ?? [],
                  normalized,
                  id,
                ),
              };
            } else if (previousProduct && isSharedProduct(previousProduct)) {
              branchesData[id] = {
                ...data,
                products: (data.products ?? []).filter(
                  (item) => item.id !== normalized.id,
                ),
              };
            }
          }
          bootRef.current = { ...boot, branchesData };
        }
      }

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
        await refreshProducts(branchId);
      } catch (error) {
        reportDbError(error);
        await refreshProducts(branchId);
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
      const branchId = activeBranchRef.current;
      const current = stateRef.current.products.find(
        (product) =>
          product.id === id && productMatchesBranch(product, branchId),
      );

      if (dataMode !== "supabase") {
        const boot = bootRef.current;
        if (boot && (!current || isSharedProduct(current))) {
          const branchesData = { ...boot.branchesData };
          for (const key of Object.keys(branchesData)) {
            if (key === branchId) continue;
            const data = branchesData[key];
            if (!data) continue;
            branchesData[key] = {
              ...data,
              products: (data.products ?? []).filter(
                (product) => product.id !== id,
              ),
            };
          }
          bootRef.current = { ...boot, branchesData };
        }
      }

      setState((prev) => ({
        ...prev,
        products: prev.products.filter((product) => product.id !== id),
        cart: prev.cart.filter((line) => line.productId !== id),
      }));

      if (dataMode !== "supabase") return;
      try {
        await deleteProductRemote(id, branchId);
        await refreshProducts(branchId);
      } catch (error) {
        reportDbError(error);
        await refreshProducts(branchId);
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

  const toggleProductAvailability = useCallback(
    async (id: string) => {
      const branchId = activeBranchRef.current;
      const current = state.products.find(
        (product) =>
          product.id === id && productMatchesBranch(product, branchId),
      );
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
        await setProductAvailabilityRemote(id, nextAvailable, branchId);
      } catch (error) {
        reportDbError(error);
        await refreshProducts(branchId);
      }
    },
    [state.products, refreshProducts],
  );

  const addStaffMember = useCallback(
    async (member: StaffMember) => {
      const activeBranchId = activeBranchRef.current;
      const branchId = member.branchId || activeBranchId;
      const nextMember: StaffMember = { ...member, branchId };
      if (dataMode === "supabase") {
        try {
          await insertStaffRemote(nextMember);
          if (branchId === activeBranchRef.current) {
            await refreshStaff(activeBranchRef.current);
          }
          return;
        } catch (error) {
          reportDbError(error);
          throw error instanceof Error ? error : new Error(messageFrom(error));
        }
      }
      if (branchId === activeBranchId) {
        setState((prev) => ({ ...prev, staff: [nextMember, ...prev.staff] }));
        return;
      }
      const boot = bootRef.current;
      if (!boot) return;
      const target = boot.branchesData[branchId] ?? seedLocalBranchData(branchId);
      bootRef.current = {
        ...boot,
        branchesData: {
          ...boot.branchesData,
          [branchId]: { ...target, staff: [nextMember, ...target.staff] },
        },
      };
    },
    [refreshStaff],
  );

  const updateStaffMember = useCallback(
    async (member: StaffMember) => {
      const activeBranchId = activeBranchRef.current;
      const branchId = member.branchId || activeBranchId;
      const updated: StaffMember = {
        ...member,
        branchId,
        name: member.name.trim(),
        phone: member.phone.trim(),
        shift: member.shift.trim(),
      };
      if (dataMode === "supabase") {
        try {
          await updateStaffMemberRemote(updated);
          // Si el integrante cambió de sucursal, hay que recargar la sede activa:
          // si salió de ella debe desaparecer del equipo visible.
          await refreshStaff(activeBranchRef.current);
          return;
        } catch (error) {
          reportDbError(error);
          throw error instanceof Error ? error : new Error(messageFrom(error));
        }
      }
      const previousBranchId =
        stateRef.current.staff.find((current) => current.id === updated.id)
          ?.branchId ?? activeBranchId;
      if (branchId === previousBranchId) {
        setState((prev) => ({
          ...prev,
          staff: prev.staff.map((current) =>
            current.id === updated.id ? updated : current,
          ),
        }));
        return;
      }
      const boot = bootRef.current;
      if (!boot) return;
      const branchesData = { ...boot.branchesData };
      const removeFrom = (id: string) => {
        const data =
          id === activeBranchId && bootRef.current
            ? {
                products: stateRef.current.products,
                orders: stateRef.current.orders,
                staff: stateRef.current.staff,
                reviews: stateRef.current.reviews,
              }
            : branchesData[id];
        return data
          ? { ...data, staff: data.staff.filter((item) => item.id !== updated.id) }
          : undefined;
      };
      const removedFrom = removeFrom(previousBranchId);
      if (removedFrom) branchesData[previousBranchId] = removedFrom;
      const target = branchesData[branchId] ?? seedLocalBranchData(branchId);
      branchesData[branchId] = {
        ...target,
        staff: [updated, ...target.staff.filter((item) => item.id !== updated.id)],
      };
      bootRef.current = { ...boot, branchesData };
      if (previousBranchId === activeBranchId) {
        setState((prev) => ({
          ...prev,
          staff: prev.staff.filter((item) => item.id !== updated.id),
        }));
      } else if (branchId === activeBranchId) {
        setState((prev) => ({
          ...prev,
          staff: [updated, ...prev.staff.filter((item) => item.id !== updated.id)],
        }));
      }
    },
    [refreshStaff],
  );

  const removeStaffMember = useCallback(
    async (id: string) => {
      const branchId = activeBranchRef.current;
      if (dataMode === "supabase") {
        try {
          const removed = await removeStaffMemberRemote(id, branchId);
          if (!removed) throw new Error("No se encontró la ficha del equipo.");
          await refreshStaff(branchId);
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
      const branchId = activeBranchRef.current;
      const current = state.staff.find(
        (member) =>
          member.id === id &&
          (!member.branchId || member.branchId === branchId),
      );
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
        await refreshStaff(branchId);
      }
    },
    [state.staff, refreshStaff],
  );

  const addReview = useCallback(
    async (review: Omit<Review, "id" | "createdAt">) => {
      const branchId = activeBranchRef.current;
      if (dataMode === "supabase") {
        try {
          await insertReviewRemote({
            branchId,
            name: review.name,
            rating: review.rating,
            comment: review.comment,
            orderId: review.orderId,
          });
          await refreshReviews(branchId);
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
            branchId,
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
      const branchId = activeBranchRef.current;
      setState((prev) => ({
        ...prev,
        reviews: prev.reviews.filter((review) => review.id !== reviewId),
      }));

      if (dataMode !== "supabase") return;
      try {
        await deleteReviewRemote(reviewId, branchId);
      } catch (error) {
        reportDbError(error);
        await refreshReviews(branchId);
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
        trackingRequested: false,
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
    const current = stateRef.current;
    const branchId = current.activeBranchId;
    const fresh = createInitialState(branchId);
    const branchesData: Record<string, LocalBranchData> = {
      [DEFAULT_BRANCH_ID]: seedLocalBranchData(DEFAULT_BRANCH_ID),
      [NORTH_BRANCH_ID]: seedLocalBranchData(NORTH_BRANCH_ID),
    };
    const next: AppState = {
      ...fresh,
      role: current.role,
      theme: current.theme,
      activeBranchId: branchId,
      branches: seedBranches,
      branchNews: seedBranchNews,
    };
    const confirmed = bootRef.current?.branchConfirmed ?? false;
    stateRef.current = next;
    activeBranchRef.current = branchId;
    bootRef.current = { state: next, branchesData, branchConfirmed: confirmed };
    setState(next);
  }, [clearRecoveredOrder]);

  const productById = useCallback(
    (id: string) => state.products.find((product) => product.id === id),
    [state.products],
  );

  const activeOrder = useMemo(
    () => {
      const order = state.orders.find(
        (item) =>
          item.id === state.activeOrderId &&
          orderMatchesBranch(item, state.activeBranchId),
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
    [state.orders, state.activeOrderId, state.activeBranchId],
  );
  const pendingOrder = useMemo(() => {
    if (!recoveredOrder) return undefined;
    if (!orderMatchesBranch(recoveredOrder, state.activeBranchId)) {
      return undefined;
    }
    const live = state.orders.find((item) => item.id === recoveredOrder.id);
    const current = live ?? recoveredOrder;
    return isRecoverablePendingOrder(current) ? current : undefined;
  }, [state.orders, state.activeBranchId, recoveredOrder]);
  const canConfirmOrderWhatsApp = canConfirmWhatsapp(
    dataMode === "supabase" ? staffSession?.role : state.role,
  );

  const value = useMemo<AppContextValue>(
    () => ({
      state,
      ready,
      storeInfo,
      updateStoreInfo,
      activeBranch,
      branchConfirmed,
      canSwitchBranch,
      switchBranch,
      chooseBranch,
      updateBranch,
      createBranch,
      addBranchNews,
      updateBranchNews,
      uploadBranchNewsImage,
      deleteBranchNews,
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
      completePasswordResetWithCode,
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
      activeBranch,
      branchConfirmed,
      canSwitchBranch,
      switchBranch,
      chooseBranch,
      updateBranch,
      createBranch,
      addBranchNews,
      updateBranchNews,
      uploadBranchNewsImage,
      deleteBranchNews,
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
      completePasswordResetWithCode,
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
