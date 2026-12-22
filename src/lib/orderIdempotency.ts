import type { PaymentMethod, ServiceType } from "../types";

/**
 * Clave de idempotencia del checkout de la tienda.
 *
 * Se guarda en localStorage junto con una huella del intento de pedido. Si el
 * cliente reintenta exactamente el mismo pedido (doble clic, reintento de red
 * o recarga con el mismo carrito y datos), se reutiliza la misma clave para
 * que `place_order` devuelva el primer pedido en lugar de crear otro. Al
 * confirmarse el pedido, la clave se limpia para que el siguiente pedido use
 * una nueva.
 */

const STORAGE_KEY = "domitacos-checkout-idempotency-v1";
const KEY_MIN_LENGTH = 8;
const KEY_MAX_LENGTH = 128;

export interface CheckoutFingerprintInput {
  serviceType: ServiceType;
  tableNumber?: number | null;
  customerName: string;
  phone: string;
  address: string;
  addressNotes: string;
  addressLatitude?: number | null;
  addressLongitude?: number | null;
  paymentMethod: PaymentMethod;
  tip: number;
  etaMinutes: number;
  items: Array<{ productId: string; quantity: number; notes?: string }>;
  waiter?: string | null;
}

interface StoredCheckoutKey {
  key: string;
  fingerprint: string;
  createdAt: number;
}

let memoryFallback: StoredCheckoutKey | null = null;
let keyCounter = 0;

export function isValidIdempotencyKey(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return (
    trimmed.length >= KEY_MIN_LENGTH && trimmed.length <= KEY_MAX_LENGTH
  );
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `dt-${crypto.randomUUID()}`;
  }
  keyCounter += 1;
  const timestamp = Date.now().toString(36);
  const randomA = Math.random().toString(36).slice(2, 12);
  const randomB = Math.random().toString(36).slice(2, 12);
  return `dt-${timestamp}-${keyCounter.toString(36)}-${randomA}${randomB}`.slice(
    0,
    KEY_MAX_LENGTH,
  );
}

export function checkoutFingerprint(input: CheckoutFingerprintInput): string {
  return JSON.stringify([
    input.serviceType,
    input.tableNumber ?? null,
    input.customerName.trim(),
    input.phone.replace(/\s+/g, " ").trim(),
    input.address.trim(),
    input.addressNotes.trim(),
    input.addressLatitude ?? null,
    input.addressLongitude ?? null,
    input.paymentMethod,
    Math.max(0, Math.round(input.tip)),
    input.etaMinutes,
    input.waiter?.trim() || null,
    (input.items ?? []).map((line) => [
      line.productId,
      Math.max(0, Math.round(line.quantity)),
      (line.notes ?? "").trim(),
    ]),
  ]);
}

function readStoredKey(): StoredCheckoutKey | null {
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredCheckoutKey>;
        if (
          isValidIdempotencyKey(parsed.key) &&
          typeof parsed.fingerprint === "string"
        ) {
          return {
            key: parsed.key.trim(),
            fingerprint: parsed.fingerprint,
            createdAt: Number(parsed.createdAt) || 0,
          };
        }
      }
    } catch {
      // localStorage puede no estar disponible; usamos el respaldo en memoria.
    }
  }
  return memoryFallback;
}

function writeStoredKey(value: StoredCheckoutKey | null): void {
  memoryFallback = value;
  if (typeof window === "undefined") return;
  try {
    if (value) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Sin localStorage, la clave vive solo mientras dure la pestaña.
  }
}

/**
 * Devuelve la clave asociada al intento actual. Si el intento cambió (huella
 * distinta) o no existía, crea y persiste una nueva.
 */
export function getCheckoutIdempotencyKey(fingerprint: string): string {
  const stored = readStoredKey();
  if (
    stored &&
    stored.fingerprint === fingerprint &&
    isValidIdempotencyKey(stored.key)
  ) {
    return stored.key;
  }

  const next: StoredCheckoutKey = {
    key: createIdempotencyKey(),
    fingerprint,
    createdAt: Date.now(),
  };
  writeStoredKey(next);
  return next.key;
}

/**
 * Limpia la clave guardada. Si se pasa `key`, solo limpia cuando coincide,
 * para no borrar la clave de un intento más reciente.
 */
export function clearCheckoutIdempotencyKey(key?: string): void {
  const stored = readStoredKey();
  if (!stored) {
    memoryFallback = null;
    return;
  }
  if (key && stored.key !== key) return;
  writeStoredKey(null);
}
