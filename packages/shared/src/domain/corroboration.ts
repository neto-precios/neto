import { type Money, withinTolerance } from "./money.ts";

// Corroboración determinista (R10): el estado de una observación es función de los datos
// originales, así que excluir una instalación y recalcular basta para revertir su efecto (FR-012c).

export const CORROBORATION_WINDOW_MS = 12 * 3_600_000;
export const VERIFICATION_WINDOW_MS = 12 * 3_600_000;
export const NORMAL_THRESHOLD = 3;
export const LARGE_CHANGE_THRESHOLD = 6;

export type ObservationStatus = "unconfirmed" | "corroborated" | "verified" | "discarded";
export type StatusReason =
  | "context_mismatch"
  | "verification_contradicted"
  | "installation_excluded";

export interface ObservationForEvaluation {
  id: string;
  installationId: string | null;
  netGroup: string | null;
  observedAt: number;
  price: Money;
  /** La instalación está habilitada para corroborar (R11). */
  eligible: boolean;
  excluded: boolean;
  contextOk: boolean;
}

export interface VerificationForEvaluation {
  checkedAt: number;
  price: Money;
  /** `confirmed`: el precio real era `price`. `contradicted`: `price` no era el precio real. */
  result: "confirmed" | "contradicted";
}

export interface Evaluation {
  status: ObservationStatus;
  reason: StatusReason | null;
  independentCount: number;
}

/**
 * Evalúa `target` frente a las observaciones de su variante (`window`, que puede incluirla) y las
 * verificaciones. Prioridad: discarded > verified > corroborated > unconfirmed.
 */
export function evaluateObservation(
  target: ObservationForEvaluation,
  window: readonly ObservationForEvaluation[],
  verifications: readonly VerificationForEvaluation[],
  lastCorroboratedBefore: Money | null,
): Evaluation {
  const independentCount = countIndependent(target, window);
  const verdict = verificationVerdict(target, verifications);
  if (target.excluded)
    return { status: "discarded", reason: "installation_excluded", independentCount };
  if (!target.contextOk)
    return { status: "discarded", reason: "context_mismatch", independentCount };
  if (verdict === "contradicted")
    return { status: "discarded", reason: "verification_contradicted", independentCount };
  if (verdict === "confirmed") return { status: "verified", reason: null, independentCount };
  const threshold = isLargeChange(target.price, lastCorroboratedBefore)
    ? LARGE_CHANGE_THRESHOLD
    : NORMAL_THRESHOLD;
  return {
    status: independentCount >= threshold ? "corroborated" : "unconfirmed",
    reason: null,
    independentCount,
  };
}

/**
 * Instalaciones habilitadas que vieron el mismo precio (±1 %) en ±12 h. Dos instalaciones de la
 * misma red cuentan como una: min(instalaciones, grupos de red) es una cota conservadora (FR-012a).
 */
function countIndependent(
  target: ObservationForEvaluation,
  window: readonly ObservationForEvaluation[],
): number {
  const installations = new Set<string>();
  const groups = new Set<string>();
  for (const o of window) {
    if (!o.installationId || !o.eligible || o.excluded || !o.contextOk) continue;
    if (Math.abs(o.observedAt - target.observedAt) > CORROBORATION_WINDOW_MS) continue;
    if (!withinTolerance(o.price, target.price)) continue;
    installations.add(o.installationId);
    // Sin grupo de red (anonimizada por retención) la instalación hace de grupo.
    groups.add(o.netGroup ?? `installation:${o.installationId}`);
  }
  return Math.min(installations.size, groups.size);
}

function verificationVerdict(
  target: ObservationForEvaluation,
  verifications: readonly VerificationForEvaluation[],
): "confirmed" | "contradicted" | null {
  let confirmed = false;
  for (const v of verifications) {
    if (Math.abs(v.checkedAt - target.observedAt) > VERIFICATION_WINDOW_MS) continue;
    const samePrice = withinTolerance(v.price, target.price);
    if (v.result === "confirmed" ? !samePrice : samePrice) return "contradicted";
    if (v.result === "confirmed") confirmed = true;
  }
  return confirmed ? "confirmed" : null;
}

/** Diferencia > 50 % respecto al último precio corroborado anterior (FR-012e). */
function isLargeChange(price: Money, last: Money | null): boolean {
  if (!last || last.currency !== price.currency) return false;
  return Math.abs(price.minor - last.minor) * 2 > last.minor;
}
