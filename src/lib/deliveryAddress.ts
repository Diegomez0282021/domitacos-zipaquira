const SHARED_RESIDENCE_PATTERN =
  /\b(conjunto|apartamento|apto\.?|torre|bloque|piso|interior|unidad|edificio|residencial)\b/i;
const STREET_PATTERN =
  /(calle|cll|carrera|cra|avenida|av\.?|diagonal|transversal|autopista|km|manzana|mz|barrio|vereda|centro)/i;

export function requiresDeliveryInstructions(address: string): boolean {
  return SHARED_RESIDENCE_PATTERN.test(address);
}

/**
 * Valida la dirección de entrega antes de continuar al pago.
 *
 * Con una ubicación verificada del mapa solo se exige que el texto no quede
 * vacío (el usuario pudo borrar la dirección visible conservando coordenadas
 * guardadas). Sin ubicación verificada se valida el texto escrito a mano.
 */
export function deliveryAddressError({
  address,
  latitude,
  longitude,
}: {
  address: string;
  latitude?: number;
  longitude?: number;
}): string | null {
  const text = address.trim();
  const hasVerifiedLocation =
    Number.isFinite(latitude) && Number.isFinite(longitude);

  if (hasVerifiedLocation) {
    return text.length > 0
      ? null
      : "Selecciona una dirección de las sugerencias.";
  }

  if (text.length < 8) {
    return "Escribe la dirección completa: calle o carrera, número y barrio.";
  }
  if (!/\d/.test(text)) {
    return "Incluye el número de la dirección. Ej: Calle 4 # 6-12.";
  }
  if (!STREET_PATTERN.test(text)) {
    return "Indica si es calle, carrera, avenida o barrio. Ej: Calle 4 # 6-12, Centro.";
  }
  return null;
}
