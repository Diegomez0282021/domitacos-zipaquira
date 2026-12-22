import { describe, expect, it } from "vitest";
import { requiresDeliveryInstructions } from "./deliveryAddress";

describe("requiresDeliveryInstructions", () => {
  it("requires details for shared residences", () => {
    expect(requiresDeliveryInstructions("Conjunto El Prado")).toBe(true);
    expect(requiresDeliveryInstructions("Calle 4 # 6-12, apto 302")).toBe(true);
    expect(requiresDeliveryInstructions("Carrera 10 # 5-20, torre B")).toBe(true);
  });

  it("does not require details for an independent house", () => {
    expect(requiresDeliveryInstructions("Calle 4 # 6-12, Centro")).toBe(false);
  });
});
