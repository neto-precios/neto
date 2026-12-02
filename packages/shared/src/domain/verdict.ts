import type { HistoryPoint, PriceLevel } from "../contracts/api.ts";
import { computeStats } from "./history-stats.ts";
import { type Money, withinTolerance } from "./money.ts";
import { DAY_MS, isConfirmed } from "./support.ts";

// Veredicto de descuento (FR-013…FR-015, R15). Se calcula en la extensión con los niveles de 90 días
// que envía el servicio; nunca se afirma "real" ni "no observado" sin base suficiente.

export const MIN_CONFIRMED_POINTS = 3;
export const MIN_SPAN_DAYS = 7;
export const STRONG_INSTALLATIONS = 5;
export const STRONG_DAYS = 2;
const WINDOW_MS = 90 * DAY_MS;

export type Verdict =
  | { kind: "real" }
  | { kind: "reference_not_observed"; usualPrice?: Money }
  | { kind: "insufficient_data" };

export interface VerdictInput {
  advertisedPrevious: Money;
  points: readonly HistoryPoint[];
  levels90d: readonly PriceLevel[];
  now: number;
}

/** FR-015: ≥ 3 puntos corroborados/verificados en 90 días que abarquen ≥ 7 días. */
export function hasEnoughData(
  points: readonly HistoryPoint[],
  now: number,
  currency?: string,
): boolean {
  const recent = points.filter(
    (p) =>
      isConfirmed(p) &&
      p.lastSeenAt >= now - WINDOW_MS &&
      (currency === undefined || p.price.currency === currency),
  );
  if (recent.length < MIN_CONFIRMED_POINTS) return false;
  const times = recent.map((p) => p.lastSeenAt);
  return Math.max(...times) - Math.min(...times) >= MIN_SPAN_DAYS * DAY_MS;
}

/** Nivel con respaldo suficiente para afirmar que el precio de referencia existió (FR-012f). */
const isStrong = (level: PriceLevel) =>
  level.support === "verified" ||
  (level.support === "corroborated" &&
    level.independentInstallations >= STRONG_INSTALLATIONS &&
    level.distinctDays >= STRONG_DAYS);

export function computeVerdict(input: VerdictInput): Verdict {
  const { advertisedPrevious, points, levels90d, now } = input;
  if (!hasEnoughData(points, now, advertisedPrevious.currency))
    return { kind: "insufficient_data" };
  const matching = levels90d.filter((level) => withinTolerance(level.price, advertisedPrevious));
  if (matching.some(isStrong)) return { kind: "real" };
  if (matching.length > 0) return { kind: "insufficient_data" };
  const usual = computeStats(points, "90d", now).usual;
  return usual
    ? { kind: "reference_not_observed", usualPrice: usual }
    : { kind: "reference_not_observed" };
}

/** FR-014: precio actual ≤ mínimo corroborado/verificado de 90 días, con los mínimos de FR-015. */
export function isLowestIn90Days(
  current: Money,
  points: readonly HistoryPoint[],
  now: number,
): boolean {
  if (!hasEnoughData(points, now, current.currency)) return false;
  const prices = points
    .filter(
      (p) =>
        isConfirmed(p) && p.lastSeenAt >= now - WINDOW_MS && p.price.currency === current.currency,
    )
    .map((p) => p.price.minor);
  return current.minor <= Math.min(...prices);
}
