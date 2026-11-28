// Prioridad de la cola de verificación manual (R14): primero lo que cambiaría un veredicto, luego
// las diferencias grandes con el último precio corroborado y, por último, instalaciones nuevas.
// Los pesos son potencias de 10 para que una razón nunca quede por debajo de la suma de las menores.

export const LARGE_DIFFERENCE = 0.5;
export const NEW_INSTALLATION_MS = 72 * 3_600_000;

export type PriorityReason = "would_change_verdict" | "large_difference" | "new_installation";

const WEIGHTS: Record<PriorityReason, number> = {
  would_change_verdict: 100,
  large_difference: 10,
  new_installation: 1,
};

export interface VerificationCandidate {
  observationId: string;
  wouldChangeVerdict: boolean;
  /** |precio − último corroborado| / último corroborado; 0 si no hay referencia. */
  deviationFromLastCorroborated: number;
  installationAgeMs: number;
}

export interface VerificationPriority {
  observationId: string;
  score: number;
  reasons: PriorityReason[];
}

export function prioritizeVerification(
  candidates: readonly VerificationCandidate[],
): VerificationPriority[] {
  return candidates
    .map((c) => {
      const reasons: PriorityReason[] = [];
      if (c.wouldChangeVerdict) reasons.push("would_change_verdict");
      if (c.deviationFromLastCorroborated > LARGE_DIFFERENCE) reasons.push("large_difference");
      if (c.installationAgeMs < NEW_INSTALLATION_MS) reasons.push("new_installation");
      return {
        candidate: c,
        entry: {
          observationId: c.observationId,
          score: reasons.reduce((s, r) => s + WEIGHTS[r], 0),
          reasons,
        },
      };
    })
    .sort(
      (a, b) =>
        b.entry.score - a.entry.score ||
        b.candidate.deviationFromLastCorroborated - a.candidate.deviationFromLastCorroborated,
    )
    .map(({ entry }) => entry);
}
