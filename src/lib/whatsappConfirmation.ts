import type { Role } from "../types";

export interface WhatsappConfirmationFields {
  confirmedAt: number | undefined;
  confirmedBy: string | undefined;
}

/**
 * Identificador interno con el que el webhook marca los pedidos verificados
 * automáticamente cuando el cliente envía su resumen por WhatsApp.
 */
export const WHATSAPP_SYSTEM_CONFIRMER_ID =
  "00000000-0000-0000-0000-000000000001";

export function isAutomatedWhatsappConfirmation(
  confirmedBy: string | undefined,
): boolean {
  return confirmedBy === WHATSAPP_SYSTEM_CONFIRMER_ID;
}

const CONFIRMATION_ROLES: readonly Role[] = [
  "admin",
  "superadmin",
  "mesero",
  "delivery",
];

export function canConfirmWhatsapp(
  role: Role | null | undefined,
): boolean {
  return role !== undefined && role !== null && CONFIRMATION_ROLES.includes(role);
}

export function isWhatsappConfirmationVerified(
  confirmation: WhatsappConfirmationFields,
): boolean {
  return (
    confirmation.confirmedAt !== undefined &&
    Number.isFinite(confirmation.confirmedAt) &&
    Boolean(confirmation.confirmedBy?.trim())
  );
}
