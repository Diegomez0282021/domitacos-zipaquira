import type { Product } from "../types";

/**
 * Un producto es parte del menú compartido salvo que se haya marcado
 * explícitamente como adicional de una sola sede (isShared === false).
 */
export function isSharedProduct(product: Pick<Product, "isShared">): boolean {
  return product.isShared !== false;
}

/** Crea la copia de un producto compartido para otra sede, conservando su disponibilidad. */
export function sharedProductForBranch(
  product: Product,
  branchId: string,
  existing?: Product,
): Product {
  return {
    ...product,
    branchId,
    isShared: true,
    available: existing ? existing.available : product.available,
  };
}

/** Inserta o actualiza un producto compartido dentro del catálogo de una sede. */
export function mergeSharedProductIntoBranch(
  products: Product[],
  product: Product,
  branchId: string,
): Product[] {
  const existing = products.find((item) => item.id === product.id);
  const next = sharedProductForBranch(product, branchId, existing);
  return existing
    ? products.map((item) => (item.id === product.id ? next : item))
    : [...products, next];
}

/**
 * Reconcilia el menú local de todas las sedes usando la sede principal como
 * fuente del menú compartido. Los productos adicionales de cada sede
 * (isShared === false o que solo existen en esa sede) se conservan.
 */
export function reconcileSharedMenu(
  productsByBranch: Record<string, Product[]>,
  mainBranchId: string,
): Record<string, Product[]> {
  const mainProducts = (productsByBranch[mainBranchId] ?? []).map((product) => ({
    ...product,
    branchId: mainBranchId,
    isShared: isSharedProduct(product),
  }));
  const sharedMain = mainProducts.filter((product) => isSharedProduct(product));
  const sharedIds = new Set(sharedMain.map((product) => product.id));
  const next: Record<string, Product[]> = {
    ...productsByBranch,
    [mainBranchId]: mainProducts,
  };

  for (const [branchId, products] of Object.entries(productsByBranch)) {
    if (branchId === mainBranchId) continue;
    const extras = products
      .filter((product) => !sharedIds.has(product.id))
      .map((product) => ({
        ...product,
        branchId,
        isShared: false,
      }));
    const shared = sharedMain.map((product) =>
      sharedProductForBranch(
        product,
        branchId,
        products.find((item) => item.id === product.id),
      ),
    );
    next[branchId] = [...shared, ...extras];
  }

  return next;
}
