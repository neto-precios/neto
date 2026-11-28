import type { HistoryPoint, PriceLevel, Support } from "../contracts/api.ts";
import type { ObservationStatus } from "./corroboration.ts";
import type { Money } from "./money.ts";
import { withinTolerance } from "./money.ts";
import { DAY_MS, lowerMedian, supportRank } from "./support.ts";

export const LEVEL_WINDOW_DAYS = 90;

/**
 * Niveles de precio de los últimos 90 días para los veredictos (R15): puntos agrupados a ±1 %
 * respecto al menor del grupo. El nivel toma el mejor respaldo; días e instalaciones se cuentan
 * solo entre los puntos con ese respaldo, para que puntos sin confirmar no inflen el respaldo
 * fuerte de FR-012f.
 */
export function buildLevels90d(points: readonly HistoryPoint[], now: number): PriceLevel[] {
  const recent = points.filter((p) => p.lastSeenAt >= now - LEVEL_WINDOW_DAYS * DAY_MS);
  return clusterByPrice(recent).map(toLevel);
}

function clusterByPrice(points: readonly HistoryPoint[]): HistoryPoint[][] {
  const sorted = [...points].sort(
    (a, b) => a.price.currency.localeCompare(b.price.currency) || a.price.minor - b.price.minor,
  );
  const clusters: HistoryPoint[][] = [];
  for (const p of sorted) {
    const current = clusters.at(-1);
    const anchor = current?.[0];
    if (current && anchor && withinTolerance(anchor.price, p.price)) current.push(p);
    else clusters.push([p]);
  }
  return clusters;
}

function toLevel(cluster: HistoryPoint[]): PriceLevel {
  const best: Support = cluster.reduce<Support>(
    (acc, p) => (supportRank(p.support) > supportRank(acc) ? p.support : acc),
    "unconfirmed",
  );
  const backing = cluster.filter((p) => p.support === best);
  const currency = cluster[0]?.price.currency ?? "";
  return {
    price: { minor: lowerMedian(cluster.map((p) => p.price.minor)) ?? 0, currency },
    support: best,
    independentInstallations: Math.max(...backing.map((p) => p.independentInstallations)),
    distinctDays: new Set(backing.map((p) => p.day)).size,
    lastSeenAt: Math.max(...cluster.map((p) => p.lastSeenAt)),
  };
}

export interface EvaluatedObservation {
  observedAt: number;
  price: Money;
  status: ObservationStatus;
  independentCount: number;
}

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Puntos diarios de una variante (tabla `price_points`): por día UTC, un punto por grupo de
 * precios a ±1 %, con el mejor respaldo del grupo y la mediana de las observaciones que lo tienen.
 * Las observaciones descartadas no generan puntos.
 */
export function aggregateDailyPoints(
  observations: readonly EvaluatedObservation[],
): HistoryPoint[] {
  const byDay = new Map<string, EvaluatedObservation[]>();
  for (const o of observations) {
    if (o.status === "discarded") continue;
    const day = dayOf(o.observedAt);
    byDay.set(day, [...(byDay.get(day) ?? []), o]);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([day, dayObservations]) =>
      clusterObservations(dayObservations).map((c) => toPoint(day, c)),
    );
}

function clusterObservations(observations: EvaluatedObservation[]): EvaluatedObservation[][] {
  const sorted = [...observations].sort(
    (a, b) => a.price.currency.localeCompare(b.price.currency) || a.price.minor - b.price.minor,
  );
  const clusters: EvaluatedObservation[][] = [];
  for (const o of sorted) {
    const current = clusters.at(-1);
    const anchor = current?.[0];
    if (current && anchor && withinTolerance(anchor.price, o.price)) current.push(o);
    else clusters.push([o]);
  }
  return clusters;
}

function toPoint(day: string, cluster: EvaluatedObservation[]): HistoryPoint {
  const support = cluster.reduce<Support>((best, o) => {
    const s = o.status as Support;
    return supportRank(s) > supportRank(best) ? s : best;
  }, "unconfirmed");
  const backing = cluster.filter((o) => o.status === support);
  const times = cluster.map((o) => o.observedAt);
  return {
    day,
    price: {
      minor: lowerMedian(backing.map((o) => o.price.minor)) ?? 0,
      currency: cluster[0]?.price.currency ?? "",
    },
    support,
    independentInstallations: Math.max(...backing.map((o) => o.independentCount)),
    firstSeenAt: Math.min(...times),
    lastSeenAt: Math.max(...times),
  };
}
