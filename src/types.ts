export type Role = "client" | "admin" | "kitchen" | "mesero" | "delivery" | "superadmin";

export type Theme = "light" | "dark";

export type Category = "Tacos" | "Para compartir";

export type ServiceType = "delivery" | "dine_in";

export type TableZone = "Salón" | "Terraza" | "Barra";

export interface ProductImage {
  id: string;
  url: string;
  /** Ruta dentro del bucket product-images, si la foto vive en Supabase Storage. */
  storagePath?: string;
}

export interface Product {
  id: string;
  branchId?: string;
  name: string;
  description: string;
  price: number;
  category: Category;
  /** Portada del producto (primera foto de la galería). */
  image: string;
  /** Galería ordenada; la primera foto es la portada. */
  images?: ProductImage[];
  badge?: string;
  spicy: 0 | 1 | 2 | 3;
  available: boolean;
  popular: boolean;
  prepTime: string;
  /**
   * true (por defecto): parte del menú compartido, visible y sincronizado en
   * todas las sedes. false: producto adicional que solo se vende en su sede.
   */
  isShared?: boolean;
}

export interface CartLine {
  productId: string;
  quantity: number;
  notes: string;
}

export interface OrderItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  notes: string;
  image: string;
}

export type OrderStatus =
  | "pending"
  /** Estado legado: la cocina actual solo usa pendiente y listo. */
  | "preparing"
  | "ready"
  | "picked_up"
  | "on_the_way"
  | "delivered";

export type PaymentMethod =
  | "cash"
  | "nequi"
  | "daviplata"
  | "bancolombia"
  | "llaves"
  /** Método legado de pedidos antiguos. */
  | "card";

export interface Order {
  id: string;
  branchId?: string;
  code: string;
  createdAt: number;
  updatedAt: number;
  status: OrderStatus;
  serviceType: ServiceType;
  tableNumber?: number;
  tableZone?: TableZone;
  /** Cuenta del cliente que hizo el pedido; vacío en comandas del personal. */
  customerId?: string;
  customerName: string;
  phone: string;
  address: string;
  addressNotes: string;
  addressLatitude?: number;
  addressLongitude?: number;
  paymentMethod: PaymentMethod;
  /** Notas del cliente para el pago o la entrega. */
  paymentNotes?: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  /** Propina opcional sumada al total. */
  tip?: number;
  etaMinutes: number;
  courier?: string;
  /** Mesero que tomó y sirve la comanda (solo servicio en mesa). */
  waiter?: string;
  /** Momento en que el mesero confirmó que la mesa quedó libre. */
  tableReleasedAt?: number;
  /** Momento en que se cobró esta comanda. */
  paidAt?: number;
  /** Momento en que el equipo verificó manualmente el mensaje de WhatsApp. */
  whatsappConfirmedAt?: number;
  /** Perfil autenticado del miembro del equipo que verificó el mensaje. */
  whatsappConfirmedBy?: string;
  /** Vence la ventana para confirmar el pedido por WhatsApp. */
  confirmationExpiresAt?: number;
  /** Versión optimista de la fila en Postgres para detectar cambios concurrentes. */
  version?: number;
}

export interface TableOrderLineInput {
  productId: string;
  quantity: number;
  notes?: string;
}

export interface TableOrderInput {
  branchId?: string;
  tableNumber: number;
  customerName: string;
  phone?: string;
  paymentMethod: PaymentMethod;
  waiter: string;
  items: TableOrderLineInput[];
  /** Clave estable por intento de comanda para que el reintento sea idempotente. */
  idempotencyKey?: string;
}

export interface Review {
  id: string;
  branchId?: string;
  name: string;
  rating: number;
  comment: string;
  createdAt: number;
  verified?: boolean;
  orderId?: string;
}

export interface CustomerDetails {
  name: string;
  phone: string;
  serviceType: ServiceType;
  tableNumber?: number;
  tableZone?: TableZone;
  address: string;
  addressNotes: string;
  addressLatitude?: number;
  addressLongitude?: number;
  paymentNotes?: string;
}

export type StaffRole = "Administradora" | "Taquero" | "Domiciliario" | "Cocina" | "Mesero";
export type StaffStatus = "active" | "break" | "off";

export interface StaffMember {
  id: string;
  branchId?: string;
  profileId?: string;
  name: string;
  role: StaffRole;
  phone: string;
  shift: string;
  status: StaffStatus;
  deliveries: number;
  rating?: number;
}

export interface StaffAccountProfile {
  id: string;
  fullName: string;
  role: Role;
}

export interface StoreInfo {
  name: string;
  address: string;
  city: string;
  phone: string;
  hours: string;
  deliveryFee?: number;
}

export interface Branch {
  id: string;
  name: string;
  address: string;
  city: string;
  phone: string;
  hours: string;
  deliveryFee: number;
  isActive: boolean;
  isNew: boolean;
  sortOrder: number;
}

export interface BranchNews {
  id: string;
  branchId: string;
  title: string;
  body: string;
  badge?: string;
  ctaLabel?: string;
  imageUrl?: string;
  isActive: boolean;
  publishedAt: number;
}

export interface AppState {
  products: Product[];
  orders: Order[];
  cart: CartLine[];
  customer: CustomerDetails;
  activeOrderId: string | null;
  trackingRequested: boolean;
  role: Role;
  theme: Theme;
  staff: StaffMember[];
  reviews: Review[];
  branches: Branch[];
  branchNews: BranchNews[];
  activeBranchId: string;
}

export type AdminView =
  | "overview"
  | "orders"
  | "tables"
  | "products"
  | "reviews"
  | "team"
  | "news"
  | "reports";
