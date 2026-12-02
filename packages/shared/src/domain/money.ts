/** Importe en unidades mínimas de la moneda (centavos para MXN). Nunca `float`, nunca 0. */
export interface Money {
  readonly minor: number;
  readonly currency: string;
}

// Formato de México: coma como separador de miles y punto decimal ("$4,599.50").
const PRICE_PATTERN = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/;

/**
 * Convierte el texto de un precio (o un número de una fuente estructurada) a unidades mínimas sin
 * pasar por aritmética de coma flotante. Devuelve `null` si no es un precio positivo reconocible:
 * un precio desconocido es ausencia, nunca 0 (principio V).
 */
export function parsePriceText(
  raw: string | number | null | undefined,
  currency: string,
): Money | null {
  const text = typeof raw === "number" ? numberToPlainText(raw) : raw?.trim();
  if (!text) return null;
  const match = PRICE_PATTERN.exec(text);
  if (!match) return null;
  const units = (match[1] ?? "").replaceAll(",", "");
  const cents = (match[2] ?? "").padEnd(2, "0");
  const minor = Number.parseInt(units, 10) * 100 + Number.parseInt(cents, 10);
  return minor > 0 ? { minor, currency } : null;
}

function numberToPlainText(value: number): string | undefined {
  if (!Number.isFinite(value) || value <= 0) return undefined;
  // `String(4599.5)` da "4599.5"; los precios de ML no llegan a notación exponencial.
  return String(value);
}

/**
 * Dos importes "coinciden" si tienen la misma moneda y su diferencia no supera el 1 % del mayor.
 * Usar el mayor como referencia hace la relación simétrica.
 */
export function withinTolerance(a: Money, b: Money): boolean {
  if (a.currency !== b.currency) return false;
  return Math.abs(a.minor - b.minor) * 100 <= Math.max(a.minor, b.minor);
}
