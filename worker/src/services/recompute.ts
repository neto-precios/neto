import {
  aggregateDailyPoints,
  checkContext,
  CORROBORATION_WINDOW_MS,
  evaluateObservation,
  type Money,
  type ObservationForEvaluation,
} from "@neto/shared";
import {
  type DirtyVariant,
  EvaluationStore,
  type SavedEvaluation,
  type StoredObservation,
} from "../adapters/d1-evaluation.ts";
import type { Deps } from "../deps.ts";

const DAY_MS = 86_400_000;
/** Las observaciones más antiguas quedan congeladas: su vínculo con la instalación se anonimiza (R9). */
export const RECOMPUTE_HORIZON_MS = 180 * DAY_MS;
export const VARIANTS_PER_RUN = 50;

const startOfDay = (ms: number) => Math.floor(ms / DAY_MS) * DAY_MS;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Trabajo de cada minuto: recalcula las variantes sucias más antiguas. */
export async function recomputeDirtyVariants(deps: Deps): Promise<void> {
  const store = new EvaluationStore(deps.env.DB);
  for (const variant of await store.listDirtyVariants(VARIANTS_PER_RUN)) {
    await recomputeVariant(store, variant, deps.clock.now());
  }
}

/**
 * Reevalúa la variante desde el inicio del día de `dirty_since − 12 h` (días completos, para poder
 * regenerar sus puntos) usando como contexto 12 h más de observaciones anteriores.
 */
async function recomputeVariant(
  store: EvaluationStore,
  variant: DirtyVariant,
  now: number,
): Promise<void> {
  const horizon = startOfDay(now - RECOMPUTE_HORIZON_MS) + DAY_MS;
  const from = Math.max(startOfDay(variant.dirtySince - CORROBORATION_WINDOW_MS), horizon);
  const all = await store.observationsSince(variant.id, from - CORROBORATION_WINDOW_MS);
  const verifications = await store.verificationsSince(
    variant.id,
    from - 2 * CORROBORATION_WINDOW_MS,
  );
  const window = all.map((o) => toEvaluationInput(o, variant));
  const before = await store.lastConfirmedBefore(variant.id, from);
  let last: Money | null = before?.price ?? null;
  // Si la ventana no confirma nada, el último corroborado es el anterior a ella (o ninguno): el que
  // estaba guardado pudo venir de una instalación ya excluida.
  let lastConfirmed: { minor: number; at: number } | null = before
    ? { minor: before.price.minor, at: before.at }
    : null;

  const evaluations: Array<SavedEvaluation & { observedAt: number; price: Money }> = [];
  for (const target of window.filter((o) => o.observedAt >= from)) {
    const result = evaluateObservation(target, window, verifications, last);
    evaluations.push({
      id: target.id,
      ...result,
      observedAt: target.observedAt,
      price: target.price,
    });
    if (result.status === "corroborated" || result.status === "verified") {
      last = target.price;
      lastConfirmed = { minor: target.price.minor, at: target.observedAt };
    }
  }

  await store.saveRecompute({
    variantId: variant.id,
    dirtyGenerationRead: variant.dirtyGeneration,
    windowStart: from,
    evaluations,
    fromDay: dayOf(from),
    points: aggregateDailyPoints(evaluations),
    lastConfirmed,
    now,
  });
  await store.refreshProductContext(variant.productId, variant.kind, variant, variant.id);
}

function toEvaluationInput(o: StoredObservation, variant: DirtyVariant): ObservationForEvaluation {
  return {
    id: o.id,
    installationId: o.installationId,
    netGroup: o.netGroup,
    observedAt: o.observedAt,
    price: o.price,
    eligible: o.eligible,
    excluded: o.excluded,
    contextOk: checkContext({ kind: variant.kind, title: o.title, sellerId: o.sellerId }, variant),
  };
}
