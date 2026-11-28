import { computeTrust, isDiscrepancy, tallyTrust } from "@neto/shared";
import { EvaluationStore } from "../adapters/d1-evaluation.ts";
import type { Deps } from "../deps.ts";

export const INSTALLATIONS_PER_RUN = 500;
const HOUR_MS = 3_600_000;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Trabajo horario (R11). Usa los estados del recálculo anterior: ese desfase rompe la circularidad
 * confianza ↔ corroboración. Si cambia la habilitación, sus variantes se recalculan.
 */
export async function recomputeTrust(deps: Deps): Promise<void> {
  const store = new EvaluationStore(deps.env.DB);
  const now = deps.clock.now();
  for (const installation of await store.installationsForTrust(INSTALLATIONS_PER_RUN)) {
    const own = await store.ownObservations(installation.id);
    const tallied = tallyTrust(
      await Promise.all(
        own.map(async (o) => {
          const observation = {
            price: { minor: o.price_minor, currency: o.currency },
            observedAt: o.observed_at,
            status: o.status,
          };
          const nearby =
            o.status === "unconfirmed"
              ? await store.confirmedPricesNear(
                  o.variant_id,
                  o.observed_at - HOUR_MS,
                  o.observed_at + HOUR_MS,
                )
              : [];
          return {
            status: o.status,
            independentCount: o.independent_count,
            discrepant: isDiscrepancy(observation, nearby),
          };
        }),
      ),
    );
    const activeDays = new Set(own.map((o) => dayOf(o.observed_at))).size;
    const trust = computeTrust(
      {
        createdAt: installation.created_at,
        activeDays,
        ...tallied,
        excluded: installation.status === "excluded",
      },
      now,
    );
    await store.saveTrust(installation.id, { activeDays, ...tallied, ...trust }, now);
    if (trust.eligible !== (installation.eligible === 1))
      await deps.repo.markInstallationVariantsDirty(installation.id);
  }
}
