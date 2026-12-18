import type { Role, StaffRole } from "../types";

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
