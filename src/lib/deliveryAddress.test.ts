import { describe, expect, it } from "vitest";
import {
  deliveryAddressError,
  requiresDeliveryInstructions,
} from "./deliveryAddress";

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

describe("deliveryAddressError", () => {
  const verified = { latitude: 5.026, longitude: -74.004 };

  it("rejects an empty address even with saved coordinates", () => {
    expect(deliveryAddressError({ address: "   ", ...verified })).toBe(
      "Selecciona una dirección de las sugerencias.",
    );
  });

  it("accepts a verified address from the map", () => {
    expect(
      deliveryAddressError({
        address: "Calle 4 # 6-12, Zipaquirá",
        ...verified,
      }),
    ).toBeNull();
  });

  it("validates a manually written address without coordinates", () => {
    expect(deliveryAddressError({ address: "Calle 4" })).toMatch(
      /dirección completa/,
    );
    expect(deliveryAddressError({ address: "Calle Centro" })).toMatch(
      /número/,
    );
    expect(deliveryAddressError({ address: "Sector 12" })).toMatch(
      /calle, carrera/,
    );
    expect(deliveryAddressError({ address: "Calle 4 # 6-12" })).toBeNull();
  });
});
