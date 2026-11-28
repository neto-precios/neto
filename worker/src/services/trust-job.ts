import { computeTrust, isDiscrepancy, tallyTrust } from "@neto/shared";
import { type TrustObservation, TrustStore, type TrustUpdate } from "../adapters/d1-trust.ts";
import type { Deps } from "../deps.ts";

export const INSTALLATIONS_PER_RUN = 500;

/**
 * Consultas D1 por ejecución, fijas sin importar INSTALLATIONS_PER_RUN: instalaciones,
 * observaciones propias, precios confirmados cercanos y un `batch` de a lo sumo dos escrituras.
 * Debe caber holgado en el límite por invocación del plan Free (50), compartido con la purga de
 * datos de red que corre en el mismo cron.
 */
export const TRUST_JOB_MAX_QUERIES = 5;

const HOUR_MS = 3_600_000;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Trabajo horario (R11). Usa los estados del recálculo anterior: ese desfase rompe la circularidad
 * confianza ↔ corroboración. Si cambia la habilitación, sus variantes se recalculan.
 */
export async function recomputeTrust(deps: Deps): Promise<void> {
  const store = new TrustStore(deps.env.DB);
  const now = deps.clock.now();
  const installations = await store.installationsForTrust(INSTALLATIONS_PER_RUN);
  if (installations.length === 0) return;
  const ids = installations.map((i) => i.id);
  const [observations, nearbyByObservation] = await Promise.all([
    store.ownObservations(ids),
    store.confirmedPricesNearUnconfirmed(ids, HOUR_MS),
  ]);
  const ownByInstallation = new Map<string, TrustObservation[]>();
  for (const o of observations) {
    const list = ownByInstallation.get(o.installation_id) ?? [];
    list.push(o);
    ownByInstallation.set(o.installation_id, list);
  }

  const updates: TrustUpdate[] = [];
  const eligibilityChanged: string[] = [];
  for (const installation of installations) {
    const own = ownByInstallation.get(installation.id) ?? [];
    const tallied = tallyTrust(
      own.map((o) => ({
        status: o.status,
        independentCount: o.independent_count,
        discrepant: isDiscrepancy(
          {
            price: { minor: o.price_minor, currency: o.currency },
            observedAt: o.observed_at,
            status: o.status,
          },
          o.status === "unconfirmed" ? (nearbyByObservation.get(o.id) ?? []) : [],
        ),
      })),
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
    updates.push({ id: installation.id, activeDays, ...tallied, ...trust });
    if (trust.eligible !== (installation.eligible === 1)) eligibilityChanged.push(installation.id);
  }
  await store.saveTrust(updates, eligibilityChanged, now);
}
