import { tableZone } from "../data";
import { productImageStoragePath } from "../lib/productImage";
import type {
  Branch,
  BranchNews,
  Category,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  Product,
  Review,
  Role,
  ServiceType,
  StaffMember,
  StaffRole,
  StaffStatus,
  TableZone,
} from "../types";

/** Filas tal como las devuelve PostgREST (snake_case). */

export interface ProductImageRow {
  id: string;
  branch_id?: string;
  product_id: string;
  image_url: string;
  storage_path: string | null;
  sort_order: number;
  created_at: string;
}

export interface ProductRow {
  id: string;
  branch_id?: string;
  name: string;
  description: string;
  price: number;
  category: string;
  image: string;
  badge: string | null;
  spicy: number;
  available: boolean;
  popular: boolean;
  prep_time: string | null;
  sort_order: number;
  is_shared?: boolean | null;
  product_images?: ProductImageRow[] | null;
}

export interface OrderRow {
  id: string;
  branch_id?: string;
  code: string;
  created_at: string;
  updated_at: string;
  status: OrderStatus;
  service_type: ServiceType;
  table_number: number | null;
  customer_id: string | null;
  customer_name: string;
  phone: string;
  address: string;
  address_notes: string;
  address_latitude?: number | null;
  address_longitude?: number | null;
  payment_method: PaymentMethod;
  subtotal: number;
  delivery_fee: number;
  total: number;
  tip: number;
  eta_minutes: number | null;
  courier: string | null;
  waiter: string | null;
  paid_at: string | null;
  table_released_at: string | null;
  whatsapp_confirmed_at: string | null;
  whatsapp_confirmed_by: string | null;
  confirmation_expires_at?: string | null;
  version?: number | null;
}

export interface OrderItemRow {
  id: number;
  branch_id?: string;
  order_id: string;
  product_id: string | null;
  name: string;
  price: number;
  quantity: number;
  notes: string;
  image: string;
}

export interface StaffRow {
  id: string;
  branch_id?: string;
  profile_id: string | null;
  name: string;
  role: string;
  phone: string;
  shift: string;
  status: StaffStatus;
  deliveries: number;
  rating: number | string | null;
}

export interface ReviewRow {
  id: string;
  branch_id?: string;
  order_id: string | null;
  name: string;
  rating: number;
  comment: string;
  verified: boolean;
  created_at: string;
}

export interface ProfileRow {
  id: string;
  full_name: string | null;
  role: Role;
  branch_id?: string | null;
}

export interface BranchRow {
  id: string;
  name: string;
  address: string;
  city: string;
  phone: string;
  hours: string;
  delivery_fee: number;
  is_active: boolean;
  is_new: boolean;
  sort_order: number;
}

export interface BranchNewsRow {
  id: string;
  branch_id: string | null;
  title: string;
  body: string;
  badge: string | null;
  cta_label: string | null;
  image_url?: string | null;
  is_active: boolean;
  published_at: string;
}

/** Ítem que devuelve la función RPC `place_order`. */
export interface OrderItemPayload {
  product_id: string;
  name: string;
  price: number;
  quantity: number;
  notes: string;
  image: string;
}

export interface PlaceOrderPayload {
  order: OrderRow;
  items: OrderItemPayload[];
}

const CATEGORIES: Category[] = ["Tacos", "Para compartir"];
const ZONES: TableZone[] = ["Salón", "Terraza", "Barra"];

function timestamp(value: string | null): number | undefined {
  if (!value) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function normalizeStatus(status: OrderStatus): OrderStatus {
  // El prototipo guardaba "preparing"; hoy la cocina usa pendiente/listo.
  return status === "preparing" ? "pending" : status;
}

export function productFromRow(row: ProductRow): Product {
  const images = [...(row.product_images ?? [])]
    .filter((image) => Boolean(image.image_url?.trim()))
    .sort(
      (a, b) =>
        Number(a.sort_order) - Number(b.sort_order) ||
        String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")) ||
        String(a.id).localeCompare(String(b.id)),
    )
    .map((image) => ({
      id: image.id,
      url: image.image_url,
      storagePath:
        image.storage_path ??
        productImageStoragePath(image.image_url) ??
        undefined,
    }));

  return {
    id: row.id,
    branchId: row.branch_id ?? undefined,
    name: row.name,
    description: row.description ?? "",
    price: Number(row.price),
    category: (CATEGORIES.includes(row.category as Category)
      ? row.category
      : "Tacos") as Category,
    image: row.image || images[0]?.url || "",
    images: images.length > 0 ? images : undefined,
    badge: row.badge ?? undefined,
    spicy: (Math.min(3, Math.max(0, Number(row.spicy))) || 0) as 0 | 1 | 2 | 3,
    available: Boolean(row.available),
    popular: Boolean(row.popular),
    prepTime: row.prep_time ?? "",
    isShared: row.is_shared !== false,
  };
}

export function orderItemFromRow(row: OrderItemRow): OrderItem {
  return {
    productId: row.product_id ?? "",
    name: row.name,
    price: Number(row.price),
    quantity: Number(row.quantity),
    notes: row.notes ?? "",
    image: row.image ?? "",
  };
}

export function orderItemFromPayload(item: OrderItemPayload): OrderItem {
  return {
    productId: item.product_id,
    name: item.name,
    price: Number(item.price),
    quantity: Number(item.quantity),
    notes: item.notes ?? "",
    image: item.image ?? "",
  };
}

export function orderFromRows(
  row: OrderRow,
  items: Array<OrderItemRow | OrderItemPayload>,
  zones: Map<number, TableZone>,
): Order {
  const dineIn = row.service_type === "dine_in";
  const tableNumber = row.table_number ?? undefined;
  const zone = dineIn
    ? (tableNumber !== undefined ? zones.get(tableNumber) : undefined) ??
      (ZONES.includes(tableZone(tableNumber) as TableZone)
        ? (tableZone(tableNumber) as TableZone)
        : "Salón")
    : undefined;

  return {
    id: row.id,
    branchId: row.branch_id ?? undefined,
    code: row.code,
    createdAt: timestamp(row.created_at) ?? Date.now(),
    updatedAt: timestamp(row.updated_at) ?? Date.now(),
    status: normalizeStatus(row.status),
    serviceType: row.service_type,
    tableNumber,
    tableZone: zone,
    customerId: row.customer_id ?? undefined,
    customerName: row.customer_name,
    phone: row.phone ?? "",
    address: row.address ?? "",
    addressNotes: row.address_notes ?? "",
    addressLatitude:
      row.address_latitude == null ? undefined : Number(row.address_latitude),
    addressLongitude:
      row.address_longitude == null ? undefined : Number(row.address_longitude),
    paymentMethod: row.payment_method,
    items: items.map((item) =>
      "order_id" in item ? orderItemFromRow(item) : orderItemFromPayload(item),
    ),
    subtotal: Number(row.subtotal),
    deliveryFee: Number(row.delivery_fee),
    total: Number(row.total),
    tip: Number(row.tip ?? 0),
    etaMinutes:
      row.eta_minutes ?? (row.service_type === "dine_in" ? 22 : 38),
    courier: row.courier ?? undefined,
    waiter: row.waiter ?? undefined,
    tableReleasedAt: timestamp(row.table_released_at),
    paidAt: timestamp(row.paid_at),
    whatsappConfirmedAt: row.whatsapp_confirmed_by
      ? timestamp(row.whatsapp_confirmed_at)
      : undefined,
    whatsappConfirmedBy: row.whatsapp_confirmed_by ?? undefined,
    confirmationExpiresAt: timestamp(row.confirmation_expires_at ?? null),
    version:
      row.version === null || row.version === undefined
        ? undefined
        : Number(row.version),
  };
}

export function staffFromRow(row: StaffRow): StaffMember {
  return {
    id: row.id,
    branchId: row.branch_id ?? undefined,
    profileId: row.profile_id ?? undefined,
    name: row.name,
    role: row.role as StaffRole,
    phone: row.phone ?? "",
    shift: row.shift ?? "",
    status: row.status,
    deliveries: Number(row.deliveries ?? 0),
    rating:
      row.rating === null || row.rating === undefined
        ? undefined
        : Number(row.rating),
  };
}

export function reviewFromRow(row: ReviewRow): Review {
  return {
    id: row.id,
    branchId: row.branch_id ?? undefined,
    name: row.name,
    rating: Number(row.rating),
    comment: row.comment ?? "",
    createdAt: timestamp(row.created_at) ?? Date.now(),
    verified: Boolean(row.verified),
    orderId: row.order_id ?? undefined,
  };
}

export function branchFromRow(row: BranchRow): Branch {
  return {
    id: row.id,
    name: row.name,
    address: row.address ?? "",
    city: row.city ?? "",
    phone: row.phone ?? "",
    hours: row.hours ?? "",
    deliveryFee: Number(row.delivery_fee ?? 0),
    isActive: Boolean(row.is_active),
    isNew: Boolean(row.is_new),
    sortOrder: Number(row.sort_order ?? 0),
  };
}

export function branchNewsFromRow(row: BranchNewsRow): BranchNews {
  return {
    id: row.id,
    branchId: row.branch_id ?? "",
    title: row.title,
    body: row.body ?? "",
    badge: row.badge ?? undefined,
    ctaLabel: row.cta_label ?? undefined,
    imageUrl: row.image_url?.trim() || undefined,
    isActive: Boolean(row.is_active),
    publishedAt: timestamp(row.published_at) ?? Date.now(),
  };
}
