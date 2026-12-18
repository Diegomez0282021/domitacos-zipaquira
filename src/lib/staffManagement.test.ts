import { describe, expect, it } from "vitest";
import { shouldAutoStartMeseroShift } from "./staffManagement";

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
