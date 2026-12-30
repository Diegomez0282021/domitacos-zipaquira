import { describe, expect, it } from "vitest";
import type { Product } from "../types";
import {
  isSharedProduct,
  mergeSharedProductIntoBranch,
  reconcileSharedMenu,
  sharedProductForBranch,
} from "./sharedMenu";

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: "alambre",
    name: "Taco de Alambre",
    description: "Carne, queso y tortilla.",
    price: 6000,
    category: "Tacos",
    image: "images/alambre.jpg",
    spicy: 1,
    available: true,
    popular: true,
    prepTime: "8 min",
    ...overrides,
  };
}

describe("sharedMenu helpers", () => {
  it("trata los productos sin marca isShared como compartidos", () => {
    expect(isSharedProduct(makeProduct())).toBe(true);
    expect(isSharedProduct(makeProduct({ isShared: true }))).toBe(true);
    expect(isSharedProduct(makeProduct({ isShared: false }))).toBe(false);
  });

  it("crea la copia para otra sede conservando la disponibilidad local", () => {
    const main = makeProduct({
      image: "https://cdn.example/taco-nuevo.jpg",
      images: [{ id: "img-1", url: "https://cdn.example/taco-nuevo.jpg" }],
    });
    const northExisting = makeProduct({
      branchId: "zipaquira-norte",
      available: false,
      image: "images/alambre.jpg",
    });
    const copy = sharedProductForBranch(main, "zipaquira-norte", northExisting);

    expect(copy).toMatchObject({
      id: "alambre",
      branchId: "zipaquira-norte",
      isShared: true,
      available: false,
      image: "https://cdn.example/taco-nuevo.jpg",
    });
    expect(copy.images?.[0]?.url).toBe("https://cdn.example/taco-nuevo.jpg");
  });

  it("inserta o actualiza el producto compartido en una sede", () => {
    const main = makeProduct({ image: "https://cdn.example/nueva.jpg" });
    const north = [makeProduct({ branchId: "zipaquira-norte", available: false })];

    const updated = mergeSharedProductIntoBranch(north, main, "zipaquira-norte");
    expect(updated).toHaveLength(1);
    expect(updated[0]).toMatchObject({
      image: "https://cdn.example/nueva.jpg",
      available: false,
      branchId: "zipaquira-norte",
      isShared: true,
    });

    const inserted = mergeSharedProductIntoBranch([], main, "zipaquira-norte");
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({
      branchId: "zipaquira-norte",
      isShared: true,
      available: true,
    });
  });

  it("reconcilia las sedes con el menú principal y conserva adicionales", () => {
    const main = [
      makeProduct({ image: "https://cdn.example/alambre-nuevo.jpg" }),
      makeProduct({ id: "extra-main", name: "Extra principal", isShared: false }),
    ];
    const north = [
      makeProduct({ branchId: "zipaquira-norte", image: "images/vieja.jpg", available: false }),
      makeProduct({
        id: "extra-norte",
        name: "Extra norte",
        branchId: "zipaquira-norte",
        isShared: false,
      }),
    ];

    const result = reconcileSharedMenu(
      { "zipaquira-centro": main, "zipaquira-norte": north },
      "zipaquira-centro",
    );

    expect(result["zipaquira-centro"]?.map((p) => p.id)).toEqual([
      "alambre",
      "extra-main",
    ]);
    expect(result["zipaquira-norte"]?.map((p) => p.id)).toEqual([
      "alambre",
      "extra-norte",
    ]);
    expect(result["zipaquira-norte"]?.[0]).toMatchObject({
      image: "https://cdn.example/alambre-nuevo.jpg",
      available: false,
      isShared: true,
    });
    expect(result["zipaquira-norte"]?.[1]).toMatchObject({
      id: "extra-norte",
      isShared: false,
    });
  });
});
