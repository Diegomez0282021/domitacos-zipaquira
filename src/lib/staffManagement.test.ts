import { describe, expect, it } from "vitest";
import {
  appRoleForStaffRole,
  shouldAutoStartMeseroShift,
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
