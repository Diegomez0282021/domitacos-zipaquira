// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import {
  blobToDataUrl,
  buildProductImagePath,
  newProductImageId,
  prepareProductImage,
  productGallery,
  productImageExtensionForType,
  productImageStoragePath,
  PRODUCT_IMAGE_MAX_INPUT_BYTES,
  validateProductImageFile,
} from "./productImage";

describe("product image helpers", () => {
  it("accepts JPG, PNG and WebP and rejects other formats", () => {
    expect(productImageExtensionForType("image/jpeg")).toBe("jpg");
    expect(productImageExtensionForType("IMAGE/PNG")).toBe("png");
    expect(productImageExtensionForType("image/webp")).toBe("webp");
    expect(productImageExtensionForType("image/gif")).toBeNull();

    expect(
      validateProductImageFile({ type: "image/gif", size: 1024 }),
    ).toBe("Usa una imagen JPG, PNG o WebP.");
    expect(
      validateProductImageFile({ type: "image/jpeg", size: 0 }),
    ).toBe("La imagen está vacía o no se pudo leer.");
    expect(
      validateProductImageFile({
        type: "image/jpeg",
        size: PRODUCT_IMAGE_MAX_INPUT_BYTES + 1,
      }),
    ).toBe("La imagen supera los 20 MB. Elige una foto más liviana.");
    expect(
      validateProductImageFile({ type: "image/jpeg", size: 2048 }),
    ).toBeNull();
  });

  it("builds a safe, unique storage path per product", () => {
    const path = buildProductImagePath("taco birria/../x", "jpg");
    expect(path).toMatch(/^products\/taco-birria-x\/[^/]+\.jpg$/);
    expect(buildProductImagePath("", "png")).toMatch(
      /^products\/producto\/[^/]+\.png$/,
    );
    expect(buildProductImagePath("taco-birria", "webp")).not.toBe(
      buildProductImagePath("taco-birria", "webp"),
    );
  });

  it("rejects invalid files before trying to optimize them", async () => {
    const file = new File(["hola"], "foto.gif", { type: "image/gif" });
    await expect(prepareProductImage(file)).rejects.toThrow(
      "Usa una imagen JPG, PNG o WebP.",
    );
  });

  it("converts a prepared blob to a data URL for local mode", async () => {
    const blob = new Blob(["hola"], { type: "text/plain" });
    await expect(blobToDataUrl(blob)).resolves.toMatch(
      /^data:text\/plain;base64,/,
    );
  });

  it("extracts the storage path only from product-images public URLs", () => {
    expect(
      productImageStoragePath(
        "https://proyecto.supabase.co/storage/v1/object/public/product-images/products/taco/foto.jpg?t=1",
      ),
    ).toBe("products/taco/foto.jpg");
    expect(
      productImageStoragePath(
        "https://proyecto.supabase.co/storage/v1/object/public/product-images/products/taco/foto%20uno.jpg",
      ),
    ).toBe("products/taco/foto uno.jpg");
    expect(productImageStoragePath("images/nachos.jpg")).toBeNull();
    expect(productImageStoragePath("data:image/jpeg;base64,abc")).toBeNull();
  });

  it("builds a gallery from explicit images or a legacy cover", () => {
    const explicit = productGallery({
      id: "taco",
      image: "https://proyecto.supabase.co/storage/v1/object/public/product-images/cover.jpg",
      images: [
        {
          id: "image-1",
          url: "https://proyecto.supabase.co/storage/v1/object/public/product-images/products/taco/1.jpg",
        },
        { id: "image-2", url: "images/nachos.jpg", storagePath: "ignored" },
        { id: "image-3", url: "   " },
      ],
    });
    expect(explicit).toHaveLength(2);
    expect(explicit[0]).toEqual({
      id: "image-1",
      url: "https://proyecto.supabase.co/storage/v1/object/public/product-images/products/taco/1.jpg",
      storagePath: "products/taco/1.jpg",
    });
    expect(explicit[1]).toEqual({
      id: "image-2",
      url: "images/nachos.jpg",
      storagePath: "ignored",
    });

    expect(
      productGallery({ id: "taco", image: "images/taco.jpg" }),
    ).toEqual([
      {
        id: "cover-taco",
        url: "images/taco.jpg",
        storagePath: undefined,
      },
    ]);
    expect(
      productGallery({
        id: "taco",
        image: "images/taco.jpg",
        images: [{ id: "blank", url: "   " }],
      }),
    ).toEqual([
      {
        id: "cover-taco",
        url: "images/taco.jpg",
        storagePath: undefined,
      },
    ]);
    expect(productGallery({ id: "taco", image: "" })).toEqual([]);
  });

  it("generates unique image identifiers", () => {
    expect(newProductImageId()).not.toBe(newProductImageId());
  });
});
