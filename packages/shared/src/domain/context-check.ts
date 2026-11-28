import type { ProductKind } from "../contracts/api.ts";

// Contexto de la observación (R13): reglas simples que delatan precios inyectados con un producto
// inventado. Mientras no hay título canónico (producto nuevo) no se descarta por título.
export const MIN_TITLE_SIMILARITY = 0.5;

function tokens(title: string): Set<string> {
  const normalized = title
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
  return new Set(normalized.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
}

/** Similitud de Jaccard entre los conjuntos de palabras normalizadas. */
export function titleSimilarity(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  const intersection = [...ta].filter((t) => tb.has(t)).length;
  const union = ta.size + tb.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function checkContext(
  observation: { kind: ProductKind; title: string; sellerId: string | null },
  product: { canonicalTitle: string | null; knownSellerId: string | null },
): boolean {
  if (
    product.canonicalTitle &&
    titleSimilarity(observation.title, product.canonicalTitle) < MIN_TITLE_SIMILARITY
  ) {
    return false;
  }
  // En catálogo el vendedor cambia legítimamente con la oferta ganadora: solo se compara en publicaciones.
  const sellerDiffers =
    observation.kind === "item" &&
    product.knownSellerId !== null &&
    observation.sellerId !== null &&
    observation.sellerId !== product.knownSellerId;
  return !sellerDiffers;
}
