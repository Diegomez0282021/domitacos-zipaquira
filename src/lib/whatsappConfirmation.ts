import type { Role } from "../types";

export interface WhatsappConfirmationFields {
  confirmedAt: number | undefined;
  confirmedBy: string | undefined;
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
