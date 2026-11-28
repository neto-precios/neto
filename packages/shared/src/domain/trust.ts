import type { ObservationStatus } from "./corroboration.ts";
import { type Money, withinTolerance } from "./money.ts";

// Confianza por instalación (R11). Valores iniciales y ajustables (Assumption de la spec).
export const MIN_AGE_MS = 72 * 3_600_000;
export const MIN_ACTIVE_DAYS = 2;
export const DISCREPANCY_WEIGHT = 3;
export const DISCREPANCY_WINDOW_MS = 3_600_000;

export interface TrustInput {
  createdAt: number;
  activeDays: number;
  matches: number;
  discrepancies: number;
  excluded: boolean;
}

export function computeTrust(
  input: TrustInput,
  now: number,
): { trustScore: number; eligible: boolean } {
  const trustScore = input.matches - DISCREPANCY_WEIGHT * input.discrepancies;
  const eligible =
    !input.excluded &&
    now - input.createdAt >= MIN_AGE_MS &&
    input.activeDays >= MIN_ACTIVE_DAYS &&
    trustScore >= 0;
  return { trustScore, eligible };
}

export interface TrustObservation {
  status: ObservationStatus;
  independentCount: number;
  /** Ver `isDiscrepancy`. */
  discrepant: boolean;
}

/**
 * Coincidencia: terminó corroborada/verificada con al menos otras 2 instalaciones.
 * Discrepancia: descartada, o contradice un precio confirmado cercano sin corroborarse nunca.
 */
export function tallyTrust(observations: readonly TrustObservation[]): {
  matches: number;
  discrepancies: number;
} {
  let matches = 0;
  let discrepancies = 0;
  for (const o of observations) {
    const confirmed = o.status === "corroborated" || o.status === "verified";
    if (confirmed && o.independentCount >= 3) matches++;
    else if (o.status === "discarded" || o.discrepant) discrepancies++;
  }
  return { matches, discrepancies };
}

/** Precio > 1 % distinto de un precio confirmado de la misma variante a ±1 h, y nunca corroborado. */
export function isDiscrepancy(
  observation: { price: Money; observedAt: number; status: ObservationStatus },
  confirmedNearby: ReadonlyArray<{ price: Money; at: number }>,
): boolean {
  if (observation.status !== "unconfirmed") return false;
  return confirmedNearby.some(
    (c) =>
      Math.abs(c.at - observation.observedAt) <= DISCREPANCY_WINDOW_MS &&
      !withinTolerance(c.price, observation.price),
  );
}
