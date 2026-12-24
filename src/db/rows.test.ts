import { describe, expect, it } from "vitest";
import { branchNewsFromRow, productFromRow, type ProductRow } from "./rows";

const baseRow: ProductRow = {
  id: "taco-birria",
  name: "Taco de Birria",
  description: "Res y queso",
  price: 15000,
  category: "Tacos",
  image: "images/taco.jpg",
  badge: null,
  spicy: 1,
  available: true,
  popular: true,
  prep_time: "10 min",
  sort_order: 1,
};

describe("productFromRow", () => {
  it("keeps legacy products with a single cover image", () => {
    const product = productFromRow(baseRow);

    expect(product.image).toBe("images/taco.jpg");
    expect(product.images).toBeUndefined();
  });

  it("orders the gallery and maps storage paths", () => {
    const product = productFromRow({
      ...baseRow,
      image:
        "https://proyecto.supabase.co/storage/v1/object/public/product-images/products/taco/cover.jpg",
      product_images: [
        {
          id: "b",
          product_id: "taco-birria",
          image_url:
            "https://proyecto.supabase.co/storage/v1/object/public/product-images/products/taco/b.jpg",
          storage_path: null,
          sort_order: 2,
          created_at: "2026-12-22T10:00:02.000Z",
        },
        {
          id: "a",
          product_id: "taco-birria",
          image_url:
            "https://proyecto.supabase.co/storage/v1/object/public/product-images/products/taco/cover.jpg",
          storage_path: "products/taco/cover.jpg",
          sort_order: 1,
          created_at: "2026-12-22T10:00:01.000Z",
        },
        {
          id: "blank",
          product_id: "taco-birria",
          image_url: "   ",
          storage_path: null,
          sort_order: 0,
          created_at: "2026-12-22T10:00:00.000Z",
        },
      ],
    });

    expect(product.images?.map((image) => image.id)).toEqual(["a", "b"]);
    expect(product.images?.[0]).toEqual({
      id: "a",
      url: "https://proyecto.supabase.co/storage/v1/object/public/product-images/products/taco/cover.jpg",
      storagePath: "products/taco/cover.jpg",
    });
    expect(product.images?.[1].storagePath).toBe("products/taco/b.jpg");
  });

  it("falls back to the first gallery image when products.image is empty", () => {
    const product = productFromRow({
      ...baseRow,
      image: "",
      product_images: [
        {
          id: "a",
          product_id: "taco-birria",
          image_url: "images/nachos.jpg",
          storage_path: null,
          sort_order: 0,
          created_at: "2026-12-22T10:00:00.000Z",
        },
      ],
    });

    expect(product.image).toBe("images/nachos.jpg");
    expect(product.images).toHaveLength(1);
  });
});

describe("branchNewsFromRow", () => {
  it("maps the optional image URL and ignores blank values", () => {
    const base = {
      id: "news-1",
      branch_id: "zipaquira-centro",
      title: "Menú actualizado",
      body: "Conoce lo nuevo",
      badge: null,
      cta_label: null,
      is_active: true,
      published_at: "2026-12-24T15:00:00.000Z",
    };

    expect(
      branchNewsFromRow({
        ...base,
        image_url:
          "https://proyecto.supabase.co/storage/v1/object/public/product-images/news/zipaquira-centro/menu.jpg",
      }).imageUrl,
    ).toContain("/product-images/news/zipaquira-centro/menu.jpg");
    expect(branchNewsFromRow({ ...base, image_url: "   " }).imageUrl).toBeUndefined();
    expect(branchNewsFromRow(base).imageUrl).toBeUndefined();
  });
});
