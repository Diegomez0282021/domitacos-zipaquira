import type { Order } from "../types";
import { isWhatsappConfirmationVerified } from "./whatsappConfirmation";

/** Ventana para que el equipo confirme un pedido hecho por un cliente. */
export const ORDER_CONFIRMATION_WINDOW_MS = 30 * 60_000;

/**
 * Milisegundos restantes para confirmar el pedido por WhatsApp, o null si ya
 * está confirmado o no tiene ventana (pedidos antiguos o del personal).
 */
export function orderConfirmationRemainingMs(
  order: Pick<
    Order,
    "confirmationExpiresAt" | "whatsappConfirmedAt" | "whatsappConfirmedBy"
  >,
  now: number,
): number | null {
  if (
    isWhatsappConfirmationVerified({
      confirmedAt: order.whatsappConfirmedAt,
      confirmedBy: order.whatsappConfirmedBy,
    })
  ) {
    return null;
  }
  if (order.confirmationExpiresAt === undefined) return null;
  return Math.max(0, order.confirmationExpiresAt - now);
}

/** Formatea milisegundos como mm:ss para la cuenta regresiva. */
export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Hay un pedido anterior que aún espera validación por WhatsApp y todavía no
 * expiró: antes de crear otro conviene preguntarle al cliente qué hacer.
 */
export function hasUnconfirmedPendingOrder(
  order:
    | Partial<
        Pick<
          Order,
          "whatsappConfirmedAt" | "whatsappConfirmedBy" | "confirmationExpiresAt"
        >
      >
    | undefined,
  now: number,
): boolean {
  if (!order) return false;
  if (
    isWhatsappConfirmationVerified({
      confirmedAt: order.whatsappConfirmedAt,
      confirmedBy: order.whatsappConfirmedBy,
    })
  ) {
    return false;
  }
  if (
    order.confirmationExpiresAt !== undefined &&
    order.confirmationExpiresAt <= now
  ) {
    return false;
  }
  return true;
}
