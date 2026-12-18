import { describe, expect, it } from "vitest";
import {
  appRoleForStaffRole,
  shouldAutoStartMeseroShift,
  staffShiftLabel,
} from "./staffManagement";

describe("shouldAutoStartMeseroShift", () => {
  it("activates only meseros after a successful staff login", () => {
    expect(shouldAutoStartMeseroShift("mesero")).toBe(true);
    expect(shouldAutoStartMeseroShift("admin")).toBe(false);
    expect(shouldAutoStartMeseroShift("kitchen")).toBe(false);
    expect(shouldAutoStartMeseroShift("delivery")).toBe(false);
    expect(shouldAutoStartMeseroShift("superadmin")).toBe(false);
    expect(shouldAutoStartMeseroShift("client")).toBe(false);
  });
});

describe("appRoleForStaffRole", () => {
  it("maps roster roles to their matching authenticated app roles", () => {
    expect(appRoleForStaffRole("Mesero")).toBe("mesero");
    expect(appRoleForStaffRole("Domiciliario")).toBe("delivery");
    expect(appRoleForStaffRole("Administradora")).toBe("admin");
    expect(appRoleForStaffRole("Taquero")).toBe("kitchen");
    expect(appRoleForStaffRole("Cocina")).toBe("kitchen");
  });
});

describe("staffShiftLabel", () => {
  it("labels missing or blank schedules instead of rendering an empty shift", () => {
    expect(staffShiftLabel(undefined)).toBe("Horario sin asignar");
    expect(staffShiftLabel(null)).toBe("Horario sin asignar");
    expect(staffShiftLabel("")).toBe("Horario sin asignar");
    expect(staffShiftLabel("   ")).toBe("Horario sin asignar");
  });

  it("keeps a configured schedule without surrounding spaces", () => {
    expect(staffShiftLabel(" 10:00 a.m. – 8:00 p.m. ")).toBe(
      "10:00 a.m. – 8:00 p.m.",
    );
  });
});
