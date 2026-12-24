import type { Product, ProductImage } from "../types";

export const PRODUCT_IMAGE_BUCKET = "product-images";
export const PRODUCT_IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";
export const PRODUCT_IMAGE_MAX_INPUT_BYTES = 20 * 1024 * 1024;
export const PRODUCT_IMAGE_MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const PRODUCT_IMAGE_MAX_DIMENSION = 1600;
export const PRODUCT_IMAGE_MAX_GALLERY = 6;

export type ProductImageExtension = "jpg" | "png" | "webp";

export interface PreparedProductImage {
  blob: Blob;
  extension: ProductImageExtension;
  contentType: string;
}

const MIME_EXTENSIONS: Record<string, ProductImageExtension> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function newProductImageId(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `image-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Extrae la ruta del bucket a partir de una URL pública de Supabase Storage.
 * Devuelve null para rutas relativas del repo o data URLs de modo local.
 */
export function productImageStoragePath(url: string): string | null {
  const marker = `/storage/v1/object/public/${PRODUCT_IMAGE_BUCKET}/`;
  const index = url.indexOf(marker);
  if (index === -1) return null;
  const raw = url.slice(index + marker.length).split("?")[0];
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * Devuelve la galería ordenada del producto. Los productos antiguos que solo
 * tienen products.image se tratan como una galería de una sola foto.
 */
export function productGallery(
  product: Pick<Product, "id" | "image" | "images">,
): ProductImage[] {
  const explicit = Array.isArray(product.images)
    ? product.images
        .filter((image) => Boolean(image.url?.trim()))
        .map((image) => ({
          id: image.id || newProductImageId(),
          url: image.url,
          storagePath:
            image.storagePath ??
            productImageStoragePath(image.url) ??
            undefined,
        }))
    : [];
  if (explicit.length > 0) return explicit;
  if (!product.image?.trim()) return [];
  return [
    {
      id: `cover-${product.id}`,
      url: product.image,
      storagePath: productImageStoragePath(product.image) ?? undefined,
    },
  ];
}

export function productImageExtensionForType(
  type: string,
): ProductImageExtension | null {
  return MIME_EXTENSIONS[type.toLowerCase()] ?? null;
}

export function validateProductImageFile(
  file: Pick<File, "type" | "size">,
): string | null {
  if (!productImageExtensionForType(file.type)) {
    return "Usa una imagen JPG, PNG o WebP.";
  }
  if (file.size <= 0) {
    return "La imagen está vacía o no se pudo leer.";
  }
  if (file.size > PRODUCT_IMAGE_MAX_INPUT_BYTES) {
    return "La imagen supera los 20 MB. Elige una foto más liviana.";
  }
  return null;
}

export function buildProductImagePath(
  productId: string,
  extension: ProductImageExtension,
): string {
  const safeId =
    productId
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "producto";
  const unique =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `products/${safeId}/${unique}.${extension}`;
}

export function buildBranchNewsImagePath(
  branchId: string,
  extension: ProductImageExtension,
): string {
  const safeId =
    branchId
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "sede";
  const unique =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `news/${safeId}/${unique}.${extension}`;
}

async function loadImage(
  file: Blob,
): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Algunos navegadores no decodifican ciertos archivos con
      // createImageBitmap; se intenta con <img> antes de usar el original.
    }
  }

  const url = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      resolve({
        source: image,
        width: image.naturalWidth || image.width,
        height: image.naturalHeight || image.height,
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No se pudo leer la imagen."));
    };
    image.src = url;
  });
}

async function optimizeProductImage(file: File): Promise<Blob | null> {
  if (typeof document === "undefined") return null;

  const loaded = await loadImage(file);
  try {
    if (loaded.width <= 0 || loaded.height <= 0) return null;
    const scale = Math.min(
      1,
      PRODUCT_IMAGE_MAX_DIMENSION / Math.max(loaded.width, loaded.height),
    );
    const width = Math.max(1, Math.round(loaded.width * scale));
    const height = Math.max(1, Math.round(loaded.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;

    // Las fotos de producto son opacas: un fondo blanco evita áreas negras
    // cuando se convierte un PNG con transparencia a JPEG.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(loaded.source, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", 0.82);
    });
    return blob && blob.size > 0 ? blob : null;
  } finally {
    loaded.cleanup();
  }
}

/**
 * Valida y optimiza la foto antes de guardarla. En navegadores compatibles la
 * reduce a 1600 px y la convierte a JPEG; si el navegador no puede procesarla,
 * conserva el archivo original siempre que no supere el límite del bucket.
 */
export async function prepareProductImage(
  file: File,
): Promise<PreparedProductImage> {
  const validation = validateProductImageFile(file);
  if (validation) throw new Error(validation);

  try {
    const optimized = await optimizeProductImage(file);
    if (optimized && optimized.size <= PRODUCT_IMAGE_MAX_UPLOAD_BYTES) {
      return {
        blob: optimized,
        extension: "jpg",
        contentType: "image/jpeg",
      };
    }
  } catch {
    // Fallback: subir el archivo original si cabe en el límite del bucket.
  }

  if (file.size > PRODUCT_IMAGE_MAX_UPLOAD_BYTES) {
    throw new Error(
      "No se pudo optimizar la imagen y supera el límite de 5 MB. Prueba con otra foto.",
    );
  }
  const extension = productImageExtensionForType(file.type);
  if (!extension) throw new Error("Usa una imagen JPG, PNG o WebP.");
  return { blob: file, extension, contentType: file.type };
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("No se pudo leer la imagen."));
      }
    };
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.readAsDataURL(blob);
  });
}
