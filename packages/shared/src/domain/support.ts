import type { HistoryPoint, Support } from "../contracts/api.ts";

export const DAY_MS = 86_400_000;

const RANK: Record<Support, number> = { unconfirmed: 0, corroborated: 1, verified: 2 };

export const supportRank = (support: Support): number => RANK[support];

/** Solo los precios corroborados o verificados sustentan estadísticos y veredictos (FR-012). */
export const isConfirmed = (point: Pick<HistoryPoint, "support">): boolean =>
  point.support !== "unconfirmed";

/** Mediana inferior: con un número par de valores devuelve el menor de los centrales, que es un
 * precio realmente observado (la media de dos precios no lo sería). */
export function lowerMedian(values: readonly number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}
