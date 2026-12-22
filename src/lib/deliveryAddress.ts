const SHARED_RESIDENCE_PATTERN =
  /\b(conjunto|apartamento|apto\.?|torre|bloque|piso|interior|unidad|edificio|residencial)\b/i;

export function requiresDeliveryInstructions(address: string): boolean {
  return SHARED_RESIDENCE_PATTERN.test(address);
}
