import type { Role, StaffRole } from "../types";

export const UNASSIGNED_SHIFT_LABEL = "Horario sin asignar";

export function staffShiftLabel(shift: string | null | undefined): string {
  const trimmed = shift?.trim() ?? "";
  return trimmed.length ? trimmed : UNASSIGNED_SHIFT_LABEL;
}

export function shouldAutoStartMeseroShift(role: Role): boolean {
  return role === "mesero";
}

export function appRoleForStaffRole(role: StaffRole): Role {
  switch (role) {
    case "Administradora":
      return "admin";
    case "Taquero":
    case "Cocina":
      return "kitchen";
    case "Mesero":
      return "mesero";
    case "Domiciliario":
      return "delivery";
  }
}
