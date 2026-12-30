import { requireSupabase } from "./client";
import { requestEmailJsRecoveryCode } from "../lib/passwordRecovery";
import {
  createIdempotencyKey,
  isValidIdempotencyKey,
} from "../lib/orderIdempotency";
import {
  buildBranchNewsImagePath,
  buildProductImagePath,
  PRODUCT_IMAGE_BUCKET,
  productImageStoragePath,
  type ProductImageExtension,
} from "../lib/productImage";
import {
  branchFromRow,
  branchNewsFromRow,
  orderFromRows,
  productFromRow,
  reviewFromRow,
  staffFromRow,
  type BranchNewsRow,
  type BranchRow,
  type OrderItemPayload,
  type OrderItemRow,
  type OrderRow,
  type PlaceOrderPayload,
  type ProductImageRow,
  type ProductRow,
  type ProfileRow,
  type ReviewRow,
  type StaffRow,
} from "./rows";
import { DEFAULT_BRANCH_ID } from "../data";
import type {
  Branch,
  BranchNews,
  Order,
  OrderStatus,
  PaymentMethod,
  Product,
  ProductImage,
  Review,
  Role,
  StaffAccountProfile,
  ServiceType,
  StaffMember,
  StaffStatus,
  TableOrderInput,
  TableZone,
} from "../types";

export interface StaffSession {
  id: string;
  email: string;
  role: Role;
  fullName: string;
  /** Sucursal asignada para roles operativos (null en admin/superadmin). */
  branchId?: string | null;
}

export const STAFF_ROLES: Role[] = [
  "admin",
  "kitchen",
  "mesero",
  "delivery",
  "superadmin",
];

export function isStaffRole(role: string): role is Role {
  return STAFF_ROLES.includes(role as Role);
}

/**
 * Qué vistas puede abrir cada rol. La administradora puede supervisar cocina,
 * mesas y domicilios; solo un superadmin entra a la vista de superadmin.
 */
export function roleCanAccess(view: Role, sessionRole: Role): boolean {
  if (view === "client" || view === sessionRole) return true;
  if (sessionRole === "superadmin") return true;
  if (sessionRole === "admin") return view !== "superadmin";
  return false;
}

function fail(error: unknown): never {
  if (error instanceof Error) throw error;
  if (error && typeof error === "object" && "message" in error) {
    throw new Error(String((error as { message: unknown }).message));
  }
  throw new Error("No se pudo completar la operación con la base de datos.");
}

interface OrderWithItems extends OrderRow {
  order_items: OrderItemRow[];
}

const ORDER_LIMIT = 2000;

const tablesCache = new Map<
  string,
  { at: number; zones: Map<number, TableZone> }
>();

export async function fetchTables(
  force = false,
  branchId?: string,
): Promise<Map<number, TableZone>> {
  const cacheKey = branchId ?? "*";
  const cached = tablesCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.at < 5 * 60_000) {
    return cached.zones;
  }

  const supabase = requireSupabase();
  let query = supabase.from("restaurant_tables").select("number, zone");
  if (branchId) query = query.eq("branch_id", branchId);
  const { data, error } = await query;
  if (error) fail(error);
  const zones = new Map<number, TableZone>();
  for (const row of (data ?? []) as Array<{ number: number; zone: string }>) {
    if (row.zone === "Salón" || row.zone === "Terraza" || row.zone === "Barra") {
      zones.set(row.number, row.zone);
    }
  }
  tablesCache.set(cacheKey, { at: Date.now(), zones });
  return zones;
}

export async function fetchBranches(): Promise<Branch[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("branches")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  if (error) fail(error);
  return ((data ?? []) as BranchRow[]).map(branchFromRow);
}

export async function fetchBranchNews(branchId?: string): Promise<BranchNews[]> {
  const supabase = requireSupabase();
  let query = supabase.from("branch_news").select("*");
  if (branchId) query = query.eq("branch_id", branchId);
  const { data, error } = await query.order("published_at", {
    ascending: false,
  });
  if (error) fail(error);
  return ((data ?? []) as BranchNewsRow[]).map(branchNewsFromRow);
}

export async function updateBranchRemote(branch: Branch): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("branches")
    .update({
      name: branch.name.trim(),
      address: branch.address.trim(),
      city: branch.city.trim(),
      phone: branch.phone.trim(),
      hours: branch.hours.trim(),
      delivery_fee: Math.max(0, Math.round(branch.deliveryFee)),
      is_active: branch.isActive,
      is_new: branch.isNew,
      sort_order: branch.sortOrder,
    })
    .eq("id", branch.id);
  if (error) fail(error);
}

export async function createBranchRemote(branch: Branch): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from("branches").insert({
    id: branch.id,
    name: branch.name.trim(),
    address: branch.address.trim(),
    city: branch.city.trim(),
    phone: branch.phone.trim(),
    hours: branch.hours.trim(),
    delivery_fee: Math.max(0, Math.round(branch.deliveryFee)),
    is_active: branch.isActive,
    is_new: branch.isNew,
    sort_order: branch.sortOrder,
  });
  if (error) fail(error);
}

export async function insertBranchNewsRemote(
  news: Omit<BranchNews, "id" | "publishedAt"> & { publishedAt?: number },
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from("branch_news").insert({
    branch_id: news.branchId || null,
    title: news.title.trim(),
    body: news.body.trim(),
    badge: news.badge?.trim() || null,
    cta_label: news.ctaLabel?.trim() || null,
    ...(news.imageUrl !== undefined
      ? { image_url: news.imageUrl.trim() || null }
      : {}),
    is_active: news.isActive,
    ...(news.publishedAt
      ? { published_at: new Date(news.publishedAt).toISOString() }
      : {}),
  });
  if (error) fail(error);
}

export async function updateBranchNewsRemote(news: BranchNews): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("branch_news")
    .update({
      branch_id: news.branchId || null,
      title: news.title.trim(),
      body: news.body.trim(),
      badge: news.badge?.trim() || null,
      cta_label: news.ctaLabel?.trim() || null,
      ...(news.imageUrl !== undefined
        ? { image_url: news.imageUrl.trim() || null }
        : {}),
      is_active: news.isActive,
      published_at: new Date(news.publishedAt).toISOString(),
    })
    .eq("id", news.id);
  if (error) fail(error);
}

export async function uploadBranchNewsImageRemote(
  branchId: string,
  image: Blob,
  extension: ProductImageExtension,
): Promise<string> {
  const supabase = requireSupabase();
  const path = buildBranchNewsImagePath(branchId, extension);
  const { error } = await supabase.storage
    .from(PRODUCT_IMAGE_BUCKET)
    .upload(path, image, {
      contentType: image.type || "image/jpeg",
      cacheControl: "31536000",
      upsert: false,
    });
  if (error) {
    if (
      String(error.statusCode) === "403" ||
      /row-level security|not authorized/i.test(error.message ?? "")
    ) {
      throw new Error("Solo un administrador puede subir imágenes de novedades.");
    }
    fail(error);
  }
  return supabase.storage.from(PRODUCT_IMAGE_BUCKET).getPublicUrl(path).data
    .publicUrl;
}

export async function deleteBranchNewsRemote(id: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from("branch_news").delete().eq("id", id);
  if (error) fail(error);
}

export async function fetchBusinessSettings(): Promise<{
  name: string;
  address: string;
  phone: string;
  hours: string;
} | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("business_settings")
    .select("name,address,phone,hours")
    .eq("id", 1)
    .maybeSingle();
  if (error) fail(error);
  return data as {
    name: string;
    address: string;
    phone: string;
    hours: string;
  } | null;
}

export async function updateBusinessSettingsRemote(input: {
  name: string;
  address: string;
  phone: string;
  hours: string;
}): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("business_settings")
    .update(input)
    .eq("id", 1);
  if (error) fail(error);
}

export async function fetchProducts(branchId?: string): Promise<Product[]> {
  const supabase = requireSupabase();
  let productQuery = supabase.from("products").select("*");
  if (branchId) productQuery = productQuery.eq("branch_id", branchId);
  const { data, error } = await productQuery
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  if (error) fail(error);

  const rows = (data ?? []) as ProductRow[];

  // La galería se consulta aparte para que el menú siga funcionando con
  // products.image mientras la migración de product_images no esté aplicada.
  let imageQuery = supabase
    .from("product_images")
    .select("id, branch_id, product_id, image_url, storage_path, sort_order, created_at");
  if (branchId) imageQuery = imageQuery.eq("branch_id", branchId);
  const { data: imageData, error: imageError } = await imageQuery
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (!imageError && imageData) {
    const byProduct = new Map<string, ProductImageRow[]>();
    for (const image of imageData as ProductImageRow[]) {
      const key = `${image.branch_id ?? branchId ?? ""}:${image.product_id}`;
      const list = byProduct.get(key) ?? [];
      list.push(image);
      byProduct.set(key, list);
    }
    for (const row of rows) {
      const key = `${row.branch_id ?? branchId ?? ""}:${row.id}`;
      row.product_images = byProduct.get(key) ?? [];
    }
  }

  return rows.map(productFromRow);
}

export async function fetchOrders(branchId?: string): Promise<Order[]> {
  const supabase = requireSupabase();
  const zones = await fetchTables(false, branchId);
  let query = supabase.from("orders").select("*, order_items(*)");
  if (branchId) query = query.eq("branch_id", branchId);
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .limit(ORDER_LIMIT);
  if (error) fail(error);
  return ((data ?? []) as OrderWithItems[]).map((row) =>
    orderFromRows(row, row.order_items ?? [], zones),
  );
}

export async function fetchStaff(branchId?: string): Promise<StaffMember[]> {
  const supabase = requireSupabase();
  let query = supabase.from("staff").select("*");
  if (branchId) query = query.eq("branch_id", branchId);
  const { data, error } = await query.order("created_at", { ascending: true });
  if (error) fail(error);
  return ((data ?? []) as StaffRow[]).map(staffFromRow);
}

export async function fetchStaffAccountProfilesRemote(
  branchId?: string,
): Promise<StaffAccountProfile[]> {
  const supabase = requireSupabase();
  void branchId;
  // Todas las cuentas de personal pueden vincularse a cualquier sucursal;
  // el administrador decide la sede asignada en la ficha del equipo.
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, branch_id")
    .in("role", ["admin", "kitchen", "mesero", "delivery"])
    .order("full_name", { ascending: true });
  if (error) fail(error);
  return ((data ?? []) as ProfileRow[]).map((profile) => ({
    id: profile.id,
    fullName:
      `${profile.full_name?.trim() || "Cuenta sin nombre"} ` +
      `(${profile.id.slice(0, 8)})`,
    role: profile.role,
  }));
}

/**
 * Clientes con perfil registrado. Solo el personal autenticado puede leer
 * `profiles` (RLS), por eso se usa en el panel de superadministración y no en
 * la tienda pública.
 */
export async function fetchRegisteredClientsCount(): Promise<number> {
  const supabase = requireSupabase();
  const { count, error } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", "client");
  if (error) fail(error);
  return count ?? 0;
}

export async function fetchReviews(branchId?: string): Promise<Review[]> {
  const supabase = requireSupabase();
  let query = supabase.from("reviews").select("*");
  if (branchId) query = query.eq("branch_id", branchId);
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) fail(error);
  return ((data ?? []) as ReviewRow[]).map(reviewFromRow);
}

// ── Sesión ──────────────────────────────────────────────────────────────────

export async function ensureClientSession(): Promise<void> {
  const supabase = requireSupabase();
  const { data } = await supabase.auth.getSession();
  if (data.session) return;
  const { error } = await supabase.auth.signInAnonymously();
  if (error) {
    if (/anonymous/i.test(error.message)) {
      throw new Error(
        "El acceso anónimo de clientes está desactivado en Supabase " +
          "(Authentication → Sign In / Providers → Anonymous sign-ins).",
      );
    }
    fail(error);
  }
}

export async function getStaffSession(): Promise<StaffSession | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.getSession();
  if (error) fail(error);
  const user = data.session?.user;
  if (!user || user.is_anonymous) return null;

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, role, branch_id")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) fail(profileError);

  const row = profile as ProfileRow | null;
  if (!row || !isStaffRole(row.role)) return null;

  return {
    id: user.id,
    email: user.email ?? "",
    role: row.role,
    fullName: row.full_name ?? user.email ?? "Equipo DomiTacos",
    branchId: row.branch_id ?? null,
  };
}

const AUTH_ERRORS: Record<string, string> = {
  "Invalid login credentials": "Correo o contraseña incorrectos.",
  "Email not confirmed": "Confirma tu correo antes de ingresar.",
  "User already registered": "Ese correo ya tiene una cuenta. Inicia sesión.",
  "Password should be at least 6 characters":
    "La contraseña debe tener al menos 6 caracteres.",
  "For security purposes, you can only request this after 60 seconds":
    "Espera un minuto antes de volver a intentarlo.",
  "Email rate limit exceeded":
    "Se enviaron demasiados correos. Espera unos minutos e inténtalo de nuevo.",
  "Unable to validate email address: invalid format":
    "El correo no tiene un formato válido.",
  "Token has expired or is invalid":
    "El código no es válido o ya venció. Pide uno nuevo.",
  "Invalid token": "El código no es válido o ya venció. Pide uno nuevo.",
};

function authMessage(message: string): string {
  if (
    /rate limit|too many|over_email_send_rate_limit|email rate limit/i.test(
      message,
    )
  ) {
    return "Se alcanzó el límite de envío de correos. Espera unos minutos y vuelve a intentarlo. Si el problema continúa, contacta a soporte.";
  }
  if (/token has expired|invalid.*(otp|token)|otp.*(expired|invalid)/i.test(message)) {
    return "El código no es válido o ya venció. Pide uno nuevo.";
  }
  const exact = AUTH_ERRORS[message];
  if (exact) return exact;
  const lower = message.toLowerCase();
  const key = Object.keys(AUTH_ERRORS).find((item) =>
    lower.includes(item.toLowerCase()),
  );
  return key ? AUTH_ERRORS[key] : message;
}

export interface CustomerSession {
  id: string;
  email: string;
  fullName: string;
}

/** Sesión real de un cliente (no anónima, no personal). */
export async function getCustomerSession(): Promise<CustomerSession | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.getSession();
  if (error) fail(error);
  const user = data.session?.user;
  if (!user || user.is_anonymous) return null;

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) fail(profileError);

  const row = profile as { full_name: string | null; role: Role } | null;
  if (!row || row.role !== "client") return null;

  return {
    id: user.id,
    email: user.email ?? "",
    fullName: row.full_name || user.email || "Cliente DomiTacos",
  };
}

export interface CustomerSignUpResult {
  session: CustomerSession | null;
  needsConfirmation: boolean;
}

export async function signUpCustomerRemote(
  fullName: string,
  email: string,
  password: string,
): Promise<CustomerSignUpResult> {
  const supabase = requireSupabase();

  // Si veníamos de una sesión anónima, la cerramos para no mezclar identidades.
  const { data: current } = await supabase.auth.getSession();
  if (current.session?.user.is_anonymous) {
    await supabase.auth.signOut();
  }

  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: {
        full_name: fullName.trim(),
        account_type: "client",
      },
    },
  });
  if (error) throw new Error(authMessage(error.message));

  if (!data.session) {
    return { session: null, needsConfirmation: true };
  }

  const session = await getCustomerSession();
  if (!session) {
    throw new Error(
      "La cuenta se creó, pero el perfil de cliente aún no está disponible. Intenta iniciar sesión.",
    );
  }
  return { session, needsConfirmation: false };
}

export type UnifiedSignInResult =
  | { kind: "staff"; staff: StaffSession }
  | { kind: "customer"; customer: CustomerSession };

/**
 * Un solo formulario para clientes y equipo. El perfil de la cuenta decide a
 * qué panel entrar; el usuario nunca ve una lista de roles.
 */
export async function signInUnifiedRemote(
  email: string,
  password: string,
): Promise<UnifiedSignInResult> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw new Error(authMessage(error.message));
  if (!data.user) throw new Error("No pudimos iniciar la sesión.");

  const staff = await getStaffSession();
  if (staff) return { kind: "staff", staff };

  const customer = await getCustomerSession();
  if (customer) return { kind: "customer", customer };

  await supabase.auth.signOut();
  throw new Error(
    "Esta cuenta no tiene acceso. Contacta al responsable de tu área.",
  );
}

export async function signInCustomerRemote(
  email: string,
  password: string,
): Promise<CustomerSession> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw new Error(authMessage(error.message));

  const user = data.user;
  if (user?.is_anonymous) {
    throw new Error("No pudimos iniciar la sesión de cliente.");
  }

  const session = await getCustomerSession();
  if (!session) {
    await supabase.auth.signOut();
    throw new Error(
      "Esta cuenta no es de cliente. Usa el acceso del equipo si eres parte del personal.",
    );
  }
  return session;
}

export async function signInStaff(
  email: string,
  password: string,
): Promise<StaffSession> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) {
    throw new Error(authMessage(error.message));
  }

  const session = await getStaffSession();
  if (!session) {
    await supabase.auth.signOut();
    throw new Error(
      "Esta cuenta no tiene acceso al panel. Contacta al responsable de tu área.",
    );
  }
  return session;
}

export async function signOutStaff(): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.signOut();
  if (error) fail(error);
}

/**
 * Solicita el código de recuperación de contraseña.
 *
 * Primero intenta el backend propio (`/api/password-recovery`), que genera el
 * OTP y el enlace con Supabase Admin y los envía por EmailJS. Si EmailJS aún
 * no está configurado o no estamos en Netlify (desarrollo local), usa el
 * correo de recuperación de Supabase Auth como respaldo.
 */
export async function requestPasswordResetRemote(
  email: string,
): Promise<"code" | "link"> {
  const trimmed = email.trim();
  const delivery = await requestEmailJsRecoveryCode(trimmed);
  if (delivery === "code") return "code";
  await requestSupabasePasswordResetRemote(trimmed);
  return "link";
}

async function requestSupabasePasswordResetRemote(email: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}/`,
  });
  if (error) throw new Error(authMessage(error.message));
}

export async function updatePasswordRemote(password: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw new Error(authMessage(error.message));
}

/**
 * Verifica el código OTP de recuperación enviado por EmailJS, actualiza la
 * contraseña y cierra la sesión de recuperación para que el usuario inicie
 * sesión con su nueva clave.
 */
export async function resetPasswordWithRecoveryCodeRemote(
  email: string,
  code: string,
  password: string,
): Promise<void> {
  const supabase = requireSupabase();
  const { error: verifyError } = await supabase.auth.verifyOtp({
    email: email.trim(),
    token: code.trim(),
    type: "recovery",
  });
  if (verifyError) throw new Error(authMessage(verifyError.message));

  const { error: updateError } = await supabase.auth.updateUser({ password });
  if (updateError) {
    await supabase.auth.signOut().catch(() => undefined);
    throw new Error(authMessage(updateError.message));
  }
  await supabase.auth.signOut().catch(() => undefined);
}

// ── Pedidos ─────────────────────────────────────────────────────────────────

export interface PlaceOrderInput {
  branchId?: string;
  serviceType: ServiceType;
  tableNumber?: number;
  customerName: string;
  phone: string;
  address: string;
  addressNotes: string;
  addressLatitude?: number;
  addressLongitude?: number;
  paymentMethod: PaymentMethod;
  tip: number;
  etaMinutes: number;
  items: Array<{ productId: string; quantity: number; notes?: string }>;
  waiter?: string;
  /** Clave estable por intento; el servidor devuelve el primer pedido si se repite. */
  idempotencyKey: string;
}

function parseOrderPayload(data: unknown): PlaceOrderPayload | null {
  let payload = data;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      return null;
    }
  }
  if (Array.isArray(payload)) payload = payload[0] ?? null;
  if (!payload || typeof payload !== "object" || !("order" in payload)) {
    return null;
  }
  const candidate = payload as {
    order?: OrderRow | null;
    items?: unknown;
  };
  if (!candidate.order || typeof candidate.order !== "object") return null;
  return {
    order: candidate.order,
    items: Array.isArray(candidate.items)
      ? (candidate.items as OrderItemPayload[])
      : [],
  };
}

export async function placeOrderRemote(input: PlaceOrderInput): Promise<Order> {
  const idempotencyKey = input.idempotencyKey?.trim();
  if (!isValidIdempotencyKey(idempotencyKey)) {
    throw new Error("El pedido requiere una clave de idempotencia válida.");
  }

  const supabase = requireSupabase();
  const payload: Record<string, unknown> = {
    p_service_type: input.serviceType,
    p_table_number: input.tableNumber ?? null,
    p_customer_name: input.customerName,
    p_phone: input.phone,
    p_address: input.address,
    p_address_notes: input.addressNotes,
    p_address_latitude: input.addressLatitude ?? null,
    p_address_longitude: input.addressLongitude ?? null,
    p_payment_method: input.paymentMethod,
    p_tip: Math.max(0, Math.round(input.tip)),
    p_eta_minutes: input.etaMinutes,
    p_items: input.items.map((line) => ({
      product_id: line.productId,
      quantity: line.quantity,
      notes: line.notes ?? "",
    })),
    p_waiter: input.waiter ?? null,
    p_idempotency_key: idempotencyKey,
  };
  if (input.branchId) payload.p_branch_id = input.branchId;
  const { data, error } = await supabase.rpc("place_order", payload);
  if (error) {
    if (error.code === "42501") {
      throw new Error("La clave de idempotencia no pertenece a esta sesión.");
    }
    fail(error);
  }

  const parsed = parseOrderPayload(data);
  if (!parsed) {
    throw new Error("La base de datos no devolvió el pedido creado.");
  }
  // Si falla la lectura de mesas, no perdemos el pedido ya creado: la zona
  // se resuelve con el mapa local de respaldo.
  const zones = await fetchTables(false, input.branchId).catch(
    () => new Map<number, TableZone>(),
  );
  return orderFromRows(parsed.order, parsed.items, zones);
}

export async function placeTableOrderRemote(
  input: TableOrderInput,
): Promise<Order> {
  const idempotencyKey =
    input.idempotencyKey?.trim() || createIdempotencyKey();
  return placeOrderRemote({
    branchId: input.branchId,
    serviceType: "dine_in",
    tableNumber: input.tableNumber,
    customerName: input.customerName,
    phone: input.phone ?? "",
    address: "",
    addressNotes: "",
    paymentMethod: input.paymentMethod,
    tip: 0,
    etaMinutes: 22,
    items: input.items,
    waiter: input.waiter,
    idempotencyKey,
  });
}

/** Pedido propio no entregado, recuperado aunque la RLS aún no lo exponga. */
export async function getPendingOrderRemote(
  branchId?: string,
): Promise<Order | null> {
  const supabase = requireSupabase();
  const { data, error } = branchId
    ? await supabase.rpc("get_my_pending_order", { p_branch_id: branchId })
    : await supabase.rpc("get_my_pending_order");
  if (error) fail(error);
  const payload = parseOrderPayload(data);
  if (!payload) return null;

  const zones = await fetchTables(false, branchId).catch(
    () => new Map<number, TableZone>(),
  );
  return orderFromRows(payload.order, payload.items, zones);
}

/**
 * Cancela un pedido propio todavía no confirmado ni preparado. Devuelve false
 * si ya no existe (por ejemplo, porque expiró y se limpió).
 */
export async function cancelPendingOrderRemote(
  orderId: string,
): Promise<boolean> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc("cancel_my_pending_order", {
    p_order_id: orderId,
  });
  if (error) {
    if (error.code === "23514") throw new Error(error.message);
    fail(error);
  }
  return Boolean(data);
}

/** Limpieza best-effort de pedidos expirados; nunca bloquea la app. */
export async function cleanupExpiredOrdersRemote(): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.rpc("cleanup_expired_orders");
  if (error) return;
}

export interface OrderStatusUpdateResult {
  id: string;
  status: OrderStatus;
  courier?: string;
  paidAt?: number;
  version: number;
  updatedAt: number;
  applied: boolean;
}

function orderStatusErrorMessage(error: {
  code?: string | null;
  message?: string | null;
}): string | null {
  switch (error.code) {
    case "40001":
      return "El pedido fue modificado por otra persona. Actualiza la lista e inténtalo de nuevo.";
    case "23514":
      return "Ese cambio de estado no está permitido para este pedido.";
    case "42501":
      return "Tu perfil no está autorizado para cambiar el estado de este pedido.";
    case "P0002":
      return "El pedido ya no existe.";
    case "28000":
      return "Tu sesión expiró. Inicia sesión de nuevo para actualizar el pedido.";
    default:
      return null;
  }
}

function parseOrderStatusUpdate(data: unknown): OrderStatusUpdateResult {
  let payload = data;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      payload = null;
    }
  }
  if (Array.isArray(payload)) payload = payload[0] ?? null;
  if (!payload || typeof payload !== "object") {
    throw new Error("Supabase no devolvió el estado actualizado del pedido.");
  }
  const row = payload as Record<string, unknown>;
  const version = Number(row.version);
  const updatedAt = Date.parse(String(row.updated_at ?? ""));
  if (
    typeof row.id !== "string" ||
    typeof row.status !== "string" ||
    !Number.isFinite(version) ||
    !Number.isFinite(updatedAt) ||
    typeof row.applied !== "boolean"
  ) {
    throw new Error("Supabase devolvió datos inválidos del pedido actualizado.");
  }
  const paidAt =
    typeof row.paid_at === "string" && row.paid_at
      ? Date.parse(row.paid_at)
      : undefined;
  return {
    id: row.id,
    status: row.status as OrderStatus,
    courier:
      typeof row.courier === "string" && row.courier.trim()
        ? row.courier
        : undefined,
    paidAt:
      paidAt !== undefined && Number.isFinite(paidAt) ? paidAt : undefined,
    version,
    updatedAt,
    applied: row.applied,
  };
}

export async function updateOrderStatusRemote(
  orderId: string,
  status: OrderStatus,
  courier?: string,
  paidAt?: number,
  expectedVersion?: number,
  branchId?: string,
): Promise<OrderStatusUpdateResult> {
  const supabase = requireSupabase();
  const payload: Record<string, unknown> = {
    p_order_id: orderId,
    p_status: status,
    p_courier: courier ?? null,
    p_paid_at:
      paidAt !== undefined ? new Date(paidAt).toISOString() : null,
    p_expected_version: expectedVersion ?? null,
  };
  if (branchId) payload.p_branch_id = branchId;
  const { data, error } = await supabase.rpc("update_order_status", payload);
  if (error) {
    const mapped = orderStatusErrorMessage(error);
    if (mapped) {
      const failure = new Error(mapped) as Error & { code?: string };
      failure.code = error.code ?? undefined;
      throw failure;
    }
    fail(error);
  }
  return parseOrderStatusUpdate(data);
}

export interface WhatsappConfirmationResult {
  confirmedAt: number;
  confirmedBy: string;
}

function parseWhatsappConfirmation(data: unknown): WhatsappConfirmationResult {
  const row = Array.isArray(data) ? data[0] : data;
  if (
    !row ||
    typeof row !== "object" ||
    !("whatsapp_confirmed_at" in row) ||
    !("whatsapp_confirmed_by" in row)
  ) {
    throw new Error("Supabase no devolvió la confirmación guardada.");
  }
  const confirmedAt = Date.parse(String(row.whatsapp_confirmed_at));
  const confirmedBy = String(row.whatsapp_confirmed_by);
  if (!Number.isFinite(confirmedAt) || !confirmedBy) {
    throw new Error("Supabase devolvió datos de confirmación inválidos.");
  }
  return { confirmedAt, confirmedBy };
}

export async function confirmWhatsappRemote(
  orderId: string,
): Promise<WhatsappConfirmationResult> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc("confirm_order_whatsapp", {
    p_order_id: orderId,
  });
  if (error) {
    if (error.code === "42501") {
      throw new Error(
        "Tu perfil no está autorizado para validar pedidos por WhatsApp.",
      );
    }
    fail(error);
  }
  return parseWhatsappConfirmation(data);
}

export async function payTableRemote(
  tableNumber: number,
  method: PaymentMethod,
  branchId?: string,
): Promise<number> {
  const supabase = requireSupabase();
  const payload: Record<string, unknown> = {
    p_table_number: tableNumber,
    p_method: method,
  };
  if (branchId) payload.p_branch_id = branchId;
  const { data, error } = await supabase.rpc("pay_table", payload);
  if (error) fail(error);
  return Number(data ?? 0);
}

export async function payOrderRemote(
  orderId: string,
  method: PaymentMethod,
  branchId?: string,
): Promise<number> {
  const supabase = requireSupabase();
  const payload: Record<string, unknown> = {
    p_order_id: orderId,
    p_method: method,
  };
  if (branchId) payload.p_branch_id = branchId;
  const { data, error } = await supabase.rpc("pay_order", payload);
  if (error) fail(error);
  return Number(data ?? 0);
}

export async function releaseTableRemote(
  tableNumber: number,
  branchId?: string,
): Promise<boolean> {
  const supabase = requireSupabase();
  const payload: Record<string, unknown> = { p_table_number: tableNumber };
  if (branchId) payload.p_branch_id = branchId;
  const { data, error } = await supabase.rpc("release_table", payload);
  if (error) fail(error);
  return Boolean(data);
}

export async function reopenTableRemote(
  tableNumber: number,
  branchId?: string,
): Promise<boolean> {
  const supabase = requireSupabase();
  const payload: Record<string, unknown> = { p_table_number: tableNumber };
  if (branchId) payload.p_branch_id = branchId;
  const { data, error } = await supabase.rpc("reopen_table", payload);
  if (error) fail(error);
  return Boolean(data);
}

// ── Menú ────────────────────────────────────────────────────────────────────

export async function upsertProductRemote(product: Product): Promise<void> {
  const supabase = requireSupabase();
  const branchId = product.branchId ?? DEFAULT_BRANCH_ID;
  const gallery = product.images
    ? product.images.filter((image) => Boolean(image.url?.trim()))
    : null;
  const coverImage =
    gallery && gallery.length > 0 ? gallery[0].url : product.image;

  const { data: current, error: readError } = await supabase
    .from("products")
    .select("sort_order, image")
    .eq("branch_id", branchId)
    .eq("id", product.id)
    .maybeSingle();
  if (readError) fail(readError);

  const previousProduct = current as {
    sort_order?: number;
    image?: string | null;
  } | null;
  const previousCoverPath = productImageStoragePath(
    String(previousProduct?.image ?? ""),
  );
  let previousPaths: string[] = previousCoverPath ? [previousCoverPath] : [];
  if (gallery !== null) {
    const { data: existing, error: existingError } = await supabase
      .from("product_images")
      .select("image_url, storage_path")
      .eq("branch_id", branchId)
      .eq("product_id", product.id);
    if (existingError) fail(existingError);
    previousPaths = [
      ...previousPaths,
      ...(
        (existing ?? []) as Array<{
          image_url: string;
          storage_path: string | null;
        }>
      )
        .map((row) => row.storage_path ?? productImageStoragePath(row.image_url))
        .filter((path): path is string => Boolean(path)),
    ];
  }

  let sortOrder = previousProduct?.sort_order;
  if (sortOrder === undefined) {
    const { data: last, error: lastError } = await supabase
      .from("products")
      .select("sort_order")
      .eq("branch_id", branchId)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lastError) fail(lastError);
    sortOrder = ((last as { sort_order: number } | null)?.sort_order ?? 0) + 1;
  }

  const productRow = {
    branch_id: branchId,
    id: product.id,
    name: product.name,
    description: product.description,
    price: Math.max(0, Math.round(product.price)),
    category: product.category,
    image: coverImage,
    badge: product.badge ?? null,
    spicy: product.spicy,
    available: product.available,
    popular: product.popular,
    prep_time: product.prepTime,
    sort_order: sortOrder,
  };
  let { error } = await supabase.from("products").upsert(
    { ...productRow, is_shared: product.isShared !== false },
    { onConflict: "branch_id,id" },
  );
  // Si la migración de menú compartido aún no se aplicó, guardar sin la
  // columna nueva para no romper la edición de productos.
  if (
    error &&
    (error.code === "42703" ||
      error.code === "PGRST204" ||
      /is_shared/i.test(error.message ?? ""))
  ) {
    const retry = await supabase.from("products").upsert(productRow, {
      onConflict: "branch_id,id",
    });
    error = retry.error;
  }
  if (error) fail(error);

  if (gallery !== null) {
    await replaceProductImagesRemote(product.id, gallery, branchId);
    const desiredPaths = new Set(
      gallery
        .map((image) => image.storagePath ?? productImageStoragePath(image.url))
        .filter((path): path is string => Boolean(path)),
    );
    await deleteUnusedProductImagesRemote(
      previousPaths.filter((path) => !desiredPaths.has(path)),
    );
  }
}

export async function replaceProductImagesRemote(
  productId: string,
  images: ProductImage[],
  branchId?: string,
): Promise<void> {
  const supabase = requireSupabase();
  const payload = images
    .filter((image) => Boolean(image.url?.trim()))
    .map((image, index) => ({
      image_url: image.url.trim(),
      storage_path:
        image.storagePath ?? productImageStoragePath(image.url) ?? null,
      sort_order: index,
    }));
  const rpcPayload: Record<string, unknown> = {
    p_product_id: productId,
    p_images: payload,
  };
  if (branchId) rpcPayload.p_branch_id = branchId;
  const { error } = await supabase.rpc("replace_product_images", rpcPayload);
  if (error) {
    if (
      String(error.code) === "42501" ||
      /permission denied|row-level security|not authorized|no autorizado/i.test(
        error.message ?? "",
      )
    ) {
      throw new Error(
        "Solo un administrador puede administrar las fotos del producto.",
      );
    }
    fail(error);
  }
}

/**
 * Elimina de Storage solo las rutas que ya no referencia ninguna galería ni
 * products.image. Se usa tras reemplazar/eliminar fotos o productos.
 */
export async function deleteUnusedProductImagesRemote(
  storagePaths: Array<string | null | undefined>,
): Promise<void> {
  const paths = [
    ...new Set(storagePaths.filter((path): path is string => Boolean(path))),
  ];
  if (paths.length === 0) return;

  const supabase = requireSupabase();
  const storage = supabase.storage.from(PRODUCT_IMAGE_BUCKET);

  for (const path of paths) {
    try {
      const publicUrl = storage.getPublicUrl(path).data.publicUrl;

      const { data: galleryByPath, error: galleryByPathError } = await supabase
        .from("product_images")
        .select("id")
        .eq("storage_path", path)
        .limit(1);
      if (galleryByPathError) throw galleryByPathError;
      if (galleryByPath && galleryByPath.length > 0) continue;

      const { data: galleryByUrl, error: galleryByUrlError } = await supabase
        .from("product_images")
        .select("id")
        .eq("image_url", publicUrl)
        .limit(1);
      if (galleryByUrlError) throw galleryByUrlError;
      if (galleryByUrl && galleryByUrl.length > 0) continue;

      const { data: productByUrl, error: productByUrlError } = await supabase
        .from("products")
        .select("id")
        .eq("image", publicUrl)
        .limit(1);
      if (productByUrlError) throw productByUrlError;
      if (productByUrl && productByUrl.length > 0) continue;

      const { error: removeError } = await storage.remove([path]);
      if (removeError) throw removeError;
    } catch {
      // La limpieza es best-effort: el producto ya quedó guardado y nunca se
      // borra un archivo si falla la verificación de referencias.
    }
  }
}

export async function uploadProductImageRemote(
  productId: string,
  image: Blob,
  extension: ProductImageExtension,
): Promise<string> {
  const supabase = requireSupabase();
  const path = buildProductImagePath(productId, extension);
  const { error } = await supabase.storage
    .from(PRODUCT_IMAGE_BUCKET)
    .upload(path, image, {
      contentType: image.type || "image/jpeg",
      cacheControl: "31536000",
      upsert: false,
    });
  if (error) {
    if (
      String(error.statusCode) === "403" ||
      /row-level security|not authorized/i.test(error.message ?? "")
    ) {
      throw new Error("Solo un administrador puede subir imágenes de productos.");
    }
    fail(error);
  }
  return supabase.storage.from(PRODUCT_IMAGE_BUCKET).getPublicUrl(path).data
    .publicUrl;
}

export async function deleteProductRemote(
  productId: string,
  branchId?: string,
): Promise<void> {
  const supabase = requireSupabase();

  let productQuery = supabase
    .from("products")
    .select("image")
    .eq("id", productId);
  if (branchId) productQuery = productQuery.eq("branch_id", branchId);
  const { data: productRow, error: productError } =
    await productQuery.maybeSingle();
  if (productError) fail(productError);

  let galleryQuery = supabase
    .from("product_images")
    .select("image_url, storage_path")
    .eq("product_id", productId);
  if (branchId) galleryQuery = galleryQuery.eq("branch_id", branchId);
  const { data: galleryRows, error: galleryError } = await galleryQuery;
  if (galleryError) fail(galleryError);

  const paths = [
    ...(
      (galleryRows ?? []) as Array<{
        image_url: string;
        storage_path: string | null;
      }>
    ).map((row) => row.storage_path ?? productImageStoragePath(row.image_url)),
    productImageStoragePath(
      String((productRow as { image?: string } | null)?.image ?? ""),
    ),
  ];

  let deleteQuery = supabase.from("products").delete().eq("id", productId);
  if (branchId) deleteQuery = deleteQuery.eq("branch_id", branchId);
  const { error } = await deleteQuery;
  if (error) fail(error);
  await deleteUnusedProductImagesRemote(paths);
}

export async function setProductAvailabilityRemote(
  productId: string,
  available: boolean,
  branchId?: string,
): Promise<void> {
  const supabase = requireSupabase();
  let query = supabase
    .from("products")
    .update({ available })
    .eq("id", productId);
  if (branchId) query = query.eq("branch_id", branchId);
  const { error } = await query;
  if (error) fail(error);
}

// ── Personal ────────────────────────────────────────────────────────────────

export async function insertStaffRemote(member: StaffMember): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from("staff").insert({
    branch_id: member.branchId ?? DEFAULT_BRANCH_ID,
    profile_id: member.profileId ?? null,
    name: member.name,
    role: member.role,
    phone: member.phone,
    shift: member.shift,
    status: member.status,
    deliveries: member.deliveries,
    rating: member.rating ?? null,
  });
  if (error) fail(error);
}

export async function setStaffStatusRemote(
  staffId: string,
  status: StaffStatus,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("staff")
    .update({ status })
    .eq("id", staffId);
  if (error) fail(error);
}

export async function updateStaffMemberRemote(
  member: StaffMember,
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("staff")
    .update({
      ...(member.branchId ? { branch_id: member.branchId } : {}),
      profile_id: member.profileId ?? null,
      name: member.name.trim(),
      phone: member.phone.trim(),
      shift: member.shift.trim(),
      status: member.status,
    })
    .eq("id", member.id);
  if (error) fail(error);
}

export async function removeStaffMemberRemote(
  staffId: string,
  branchId?: string,
): Promise<boolean> {
  const supabase = requireSupabase();
  const payload: Record<string, unknown> = { p_staff_id: staffId };
  if (branchId) payload.p_branch_id = branchId;
  const { data, error } = await supabase.rpc("remove_staff_member", payload);
  if (error) fail(error);
  return Boolean(data);
}

export async function startMeseroShiftRemote(): Promise<boolean> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc("start_mesero_shift");
  if (error) fail(error);
  return Boolean(data);
}

// ── Reseñas ─────────────────────────────────────────────────────────────────

export async function insertReviewRemote(review: {
  branchId?: string;
  name: string;
  rating: number;
  comment: string;
  orderId?: string;
}): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from("reviews").insert({
    ...(review.branchId ? { branch_id: review.branchId } : {}),
    name: review.name,
    rating: Math.min(5, Math.max(1, Math.round(review.rating))),
    comment: review.comment,
    order_id: review.orderId ?? null,
  });
  if (error) fail(error);
}

export async function deleteReviewRemote(
  reviewId: string,
  branchId?: string,
): Promise<void> {
  const supabase = requireSupabase();
  let query = supabase.from("reviews").delete().eq("id", reviewId);
  if (branchId) query = query.eq("branch_id", branchId);
  const { error } = await query;
  if (error) fail(error);
}
