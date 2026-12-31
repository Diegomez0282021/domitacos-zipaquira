import { describe, expect, it } from "vitest";
import {
  DEFAULT_BRANCH_ID,
  NORTH_BRANCH_ID,
  createSeedOrders,
  createSeedOrdersForBranch,
  createSeedOrdersNorth,
  seedBranches,
  seedProducts,
  seedProductsNorth,
} from "./data";

const expectedMenu = [
  ["alambre", "Taco de Alambre", 6000, "Tacos"],
  ["pastor", "Taco al Pastor", 6000, "Tacos"],
  ["cochinita", "Taco de Cochinita Pibil", 6000, "Tacos"],
  ["birria", "Taco de Birria", 7000, "Tacos"],
  ["suadero", "Taco de Suadero", 7000, "Tacos"],
  ["campechano", "Taco Campechano", 6000, "Tacos"],
  ["nachos", "Nachos", 28000, "Para compartir"],
  ["burritos", "Burritos", 23000, "Para compartir"],
  ["quesadillas", "Quesadillas", 18000, "Para compartir"],
  ["gringas", "Gringas", 15000, "Para compartir"],
  ["sopes", "Sopes (3)", 15000, "Para compartir"],
] as const;

describe("menú real de Tacos Xochimilco", () => {
  it("expone exactamente los 11 productos con sus precios y categorías", () => {
    expect(
      seedProducts.map((product) => [
        product.id,
        product.name,
        product.price,
        product.category,
      ]),
    ).toEqual(expectedMenu.map((row) => [...row]));
  });

  it("incluye descripciones congruentes con cada platillo", () => {
    const byId = Object.fromEntries(
      seedProducts.map((product) => [product.id, product]),
    );

    expect(byId.alambre.description).toContain(
      "Carne de res, tocineta, chorizo, pimentón, cebolla y queso.",
    );
    expect(byId.pastor.description).toContain(
      "Cerdo adobado en chile guajillo y ancho, con piña.",
    );
    expect(byId.cochinita.description).toContain(
      "Cerdo en jugo de naranja, achiote y especias.",
    );
    expect(byId.birria.description).toContain(
      "Res a fuego lento en consomé de chiles secos, con consomé para dippear.",
    );
    expect(byId.suadero.description).toContain(
      "Punta de pecho de res cocida en hierbas.",
    );
    expect(byId.campechano.description).toContain("Suadero con chorizo.");

    for (const product of seedProducts.slice(0, 6)) {
      expect(product.description).toContain(
        "En tortilla de maíz con cilantro, cebolla y salsa.",
      );
    }

    expect(byId.nachos.description).toBe(
      "Totopos de maíz con queso cheddar, frijoles y proteína a tu elección.",
    );
    expect(byId.burritos.description).toBe(
      "Proteína, frijoles y queso en tortilla de harina de 30 cm.",
    );
    expect(byId.quesadillas.description).toBe(
      "Tortilla de harina de 15 cm con queso y proteína.",
    );
    expect(byId.gringas.description).toBe(
      "Pastor con queso y piña entre dos tortillas de harina.",
    );
    expect(byId.sopes.description).toBe(
      "Base de masa gruesa con frijoles, pollo o chorizo, crema, queso y lechuga.",
    );
  });

  it("asigna una imagen distinta a cada producto", () => {
    const images = seedProducts.map((product) => product.image);

    expect(images.every((image) => image.startsWith("images/"))).toBe(true);
    expect(new Set(images).size).toBe(seedProducts.length);
  });

  it("mantiene el mismo catálogo en la sede norte", () => {
    expect(seedProductsNorth).toHaveLength(seedProducts.length);
    expect(
      seedProductsNorth.every(
        (product) =>
          product.branchId === NORTH_BRANCH_ID &&
          product.available === true &&
          product.isShared !== false,
      ),
    ).toBe(true);
  });

  it("muestra Café Estación como sede principal y Restaurante Xochimilco como secundaria", () => {
    const main = seedBranches.find((branch) => branch.id === DEFAULT_BRANCH_ID);
    expect(main).toMatchObject({
      name: "Café Estación",
      address: "Cra. 10a #506",
      city: "Zipaquirá, Cundinamarca",
    });
    const secondary = seedBranches.find(
      (branch) => branch.id === NORTH_BRANCH_ID,
    );
    expect(secondary).toMatchObject({
      name: "Restaurante Xochimilco",
      address:
        "Calle 3D # 13-12, Local 2C, Centro Comercial Nogal, Barrio San Pablo",
      city: "Zipaquirá, Cundinamarca",
    });
  });

  it("solo arma pedidos de ejemplo con productos vigentes del menú", () => {
    const validIds = new Set(seedProducts.map((product) => product.id));
    const orders = [
      ...createSeedOrders(),
      ...createSeedOrdersNorth(),
      ...createSeedOrdersForBranch(NORTH_BRANCH_ID),
    ];

    expect(orders.length).toBeGreaterThan(0);
    for (const order of orders) {
      for (const item of order.items) {
        expect(validIds.has(item.productId)).toBe(true);
      }
    }
  });
});
