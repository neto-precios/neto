import type { HistoryPoint, Support } from "../../src/contracts/api.ts";
import { DAY } from "./fakes.ts";

export const T0 = Date.UTC(2026, 10, 1); // 2026-11-01T00:00Z

export const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Punto diario: `dayIndex` días después de T0, a las `hour` UTC. */
export function point(
  dayIndex: number,
  minor: number,
  support: Support = "corroborated",
  opts: { hour?: number; installations?: number; currency?: string } = {},
): HistoryPoint {
  const at = T0 + dayIndex * DAY + (opts.hour ?? 12) * 3_600_000;
  return {
    day: dayOf(at),
    price: { minor, currency: opts.currency ?? "MXN" },
    support,
    independentInstallations: opts.installations ?? 3,
    firstSeenAt: at,
    lastSeenAt: at,
  };
}
