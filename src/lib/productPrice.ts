export const MAX_COP_PRODUCT_PRICE = 10_000_000;
export const DEFAULT_NEW_PRODUCT_PRICE = 0;

export function sanitizeCopPriceInput(value: string): string {
  return value.replace(/\D/g, "");
}

export function parseCopPriceInput(value: string): number {
  const digits = sanitizeCopPriceInput(value);
  if (!digits) return 0;
  const price = Number(digits);
  return Number.isSafeInteger(price) ? price : 0;
}

export function canonicalizeCopPriceInput(value: string): string {
  const digits = sanitizeCopPriceInput(value);
  if (!digits) return "";
  const price = Number(digits);
  return Number.isSafeInteger(price) ? String(price) : digits;
}

export function isValidCopProductPrice(price: number): boolean {
  return (
    Number.isSafeInteger(price) &&
    price >= 1_000 &&
    price <= MAX_COP_PRODUCT_PRICE
  );
}
