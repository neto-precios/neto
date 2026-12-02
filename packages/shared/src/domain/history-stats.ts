import type { HistoryPoint } from "../contracts/api.ts";
import type { Money } from "./money.ts";
import { DAY_MS, isConfirmed, lowerMedian } from "./support.ts";

export type HistoryRange = "30d" | "90d" | "all";

export const RANGE_DAYS: Record<Exclude<HistoryRange, "all">, number> = { "30d": 30, "90d": 90 };

/** Estadísticos del panel (FR-002/FR-003). Campos ausentes si no hay datos confirmados. */
export interface HistoryStats {
  current?: { price: Money; at: number };
  min?: Money;
  max?: Money;
  usual?: Money;
  firstObservedAt?: number;
}

/**
 * Calcula los estadísticos con puntos corroborados/verificados. El rango limita mín./máx./habitual;
 * el precio actual y la primera observación se refieren a todo el historial.
 */
export function computeStats(
  points: readonly HistoryPoint[],
  range: HistoryRange,
  now: number,
): HistoryStats {
  const confirmed = points.filter(isConfirmed);
  const latest = maxBy(confirmed, (p) => p.lastSeenAt);
  if (!latest) return {};
  const currency = latest.price.currency;
  const sameCurrency = confirmed.filter((p) => p.price.currency === currency);
  const inRange =
    range === "all"
      ? sameCurrency
      : sameCurrency.filter((p) => p.lastSeenAt >= now - RANGE_DAYS[range] * DAY_MS);
  const money = (minor: number | undefined): Money | undefined =>
    minor === undefined ? undefined : { minor, currency };
  const prices = inRange.map((p) => p.price.minor);
  const stats: HistoryStats = {
    current: { price: latest.price, at: latest.lastSeenAt },
    firstObservedAt: Math.min(...sameCurrency.map((p) => p.firstSeenAt)),
  };
  const min = money(prices.length ? Math.min(...prices) : undefined);
  const max = money(prices.length ? Math.max(...prices) : undefined);
  const usual = money(lowerMedian(lastPricePerDay(inRange)));
  if (min) stats.min = min;
  if (max) stats.max = max;
  if (usual) stats.usual = usual;
  return stats;
}

/** Un precio por día: el último visto ese día (R15). */
export function lastPricePerDay(points: readonly HistoryPoint[]): number[] {
  const byDay = new Map<string, HistoryPoint>();
  for (const p of points) {
    const previous = byDay.get(p.day);
    if (!previous || p.lastSeenAt > previous.lastSeenAt) byDay.set(p.day, p);
  }
  return [...byDay.values()].map((p) => p.price.minor);
}

function maxBy<T>(items: readonly T[], key: (item: T) => number): T | undefined {
  let best: T | undefined;
  for (const item of items) if (best === undefined || key(item) > key(best)) best = item;
  return best;
}
