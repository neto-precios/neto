import type { HistoryPoint, HistoryResponse, Support } from "@neto/shared";

export const DAY = 86_400_000;
export const NOW = Date.UTC(2026, 10, 28, 12);

export function hp(
  daysAgo: number,
  minor: number,
  support: Support = "corroborated",
  installations = 3,
): HistoryPoint {
  const at = NOW - daysAgo * DAY;
  return {
    day: new Date(at).toISOString().slice(0, 10),
    price: { minor, currency: "MXN" },
    support,
    independentInstallations: installations,
    firstSeenAt: at,
    lastSeenAt: at,
  };
}

export function history(points: HistoryPoint[]): HistoryResponse {
  return {
    variantId: "MLM:catalog:MLM47104346:MLM51032045",
    currency: "MXN",
    firstObservedAt: points.find((p) => p.support !== "unconfirmed")?.firstSeenAt ?? null,
    points,
    levels90d: [],
    lastCorroborated: null,
    generatedAt: NOW,
  };
}
