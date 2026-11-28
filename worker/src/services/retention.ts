import { EvaluationStore } from "../adapters/d1-evaluation.ts";
import type { Deps } from "../deps.ts";

const DAY_MS = 86_400_000;
/** Vínculo instalación ↔ observación: 180 días (R9). Observaciones originales: 400 días (R16). */
export const ANONYMIZE_AFTER_MS = 180 * DAY_MS;
export const DELETE_AFTER_MS = 400 * DAY_MS;

export async function applyRetention(deps: Deps): Promise<void> {
  const store = new EvaluationStore(deps.env.DB);
  const now = deps.clock.now();
  await store.deleteBefore(now - DELETE_AFTER_MS);
  await store.anonymizeBefore(now - ANONYMIZE_AFTER_MS);
}
