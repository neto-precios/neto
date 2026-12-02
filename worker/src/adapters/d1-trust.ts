import type { Money, ObservationStatus } from "@neto/shared";

// Acceso a D1 del trabajo de confianza (R11). Cada método es UNA consulta sobre todo el lote de
// instalaciones (los IDs viajan como un solo parámetro JSON, sin el tope de 100 parámetros de D1),
// así el trabajo hace un número fijo de consultas por ejecución, sin importar el tamaño del lote.

const CONFIRMED = "('corroborated', 'verified')";

export interface TrustInstallation {
  id: string;
  created_at: number;
  status: "active" | "excluded";
  eligible: number;
}

export interface TrustObservation {
  id: string;
  installation_id: string;
  variant_id: string;
  observed_at: number;
  price_minor: number;
  currency: string;
  status: ObservationStatus;
  independent_count: number;
}

export interface TrustUpdate {
  id: string;
  activeDays: number;
  matches: number;
  discrepancies: number;
  trustScore: number;
  eligible: boolean;
}

export class TrustStore {
  constructor(private readonly db: D1Database) {}

  async installationsForTrust(limit: number): Promise<TrustInstallation[]> {
    const { results } = await this.db
      .prepare(
        "SELECT id, created_at, status, eligible FROM installations ORDER BY trust_updated_at, id LIMIT ?",
      )
      .bind(limit)
      .all<TrustInstallation>();
    return results;
  }

  async ownObservations(installationIds: readonly string[]): Promise<TrustObservation[]> {
    if (installationIds.length === 0) return [];
    const { results } = await this.db
      .prepare(
        `SELECT id, installation_id, variant_id, observed_at, price_minor, currency, status, independent_count
         FROM observations WHERE installation_id IN (SELECT value FROM json_each(?))`,
      )
      .bind(JSON.stringify(installationIds))
      .all<TrustObservation>();
    return results;
  }

  /**
   * Precios confirmados de la misma variante a ±`windowMs` de cada observación sin confirmar de
   * las instalaciones dadas, agrupados por ID de observación (una consulta en vez de N+1).
   */
  async confirmedPricesNearUnconfirmed(
    installationIds: readonly string[],
    windowMs: number,
  ): Promise<Map<string, Array<{ price: Money; at: number }>>> {
    const byObservation = new Map<string, Array<{ price: Money; at: number }>>();
    if (installationIds.length === 0) return byObservation;
    const { results } = await this.db
      .prepare(
        `SELECT u.id AS observation_id, c.price_minor, c.currency, c.observed_at
         FROM observations u
         JOIN observations c
           ON c.variant_id = u.variant_id AND c.status IN ${CONFIRMED}
          AND c.observed_at BETWEEN u.observed_at - ?2 AND u.observed_at + ?2
         WHERE u.status = 'unconfirmed' AND u.installation_id IN (SELECT value FROM json_each(?1))`,
      )
      .bind(JSON.stringify(installationIds), windowMs)
      .all<{
        observation_id: string;
        price_minor: number;
        currency: string;
        observed_at: number;
      }>();
    for (const r of results) {
      const list = byObservation.get(r.observation_id) ?? [];
      list.push({ price: { minor: r.price_minor, currency: r.currency }, at: r.observed_at });
      byObservation.set(r.observation_id, list);
    }
    return byObservation;
  }

  /**
   * Guarda la confianza de todo el lote y marca sucias las variantes de las instalaciones cuya
   * habilitación cambió, en un solo `batch` (transaccional) de a lo sumo dos sentencias.
   */
  async saveTrust(
    updates: readonly TrustUpdate[],
    eligibilityChanged: readonly string[],
    now: number,
  ): Promise<void> {
    if (updates.length === 0) return;
    const rows = updates.map((u) => ({ ...u, eligible: u.eligible ? 1 : 0 }));
    const statements = [
      this.db
        .prepare(
          `UPDATE installations SET
             active_days = t.active_days, matches = t.matches, discrepancies = t.discrepancies,
             trust_score = t.trust_score, eligible = t.eligible, trust_updated_at = ?2
           FROM (SELECT json_extract(value, '$.id') AS id,
                        json_extract(value, '$.activeDays') AS active_days,
                        json_extract(value, '$.matches') AS matches,
                        json_extract(value, '$.discrepancies') AS discrepancies,
                        json_extract(value, '$.trustScore') AS trust_score,
                        json_extract(value, '$.eligible') AS eligible
                 FROM json_each(?1)) AS t
           WHERE installations.id = t.id`,
        )
        .bind(JSON.stringify(rows), now),
    ];
    if (eligibilityChanged.length > 0)
      statements.push(
        this.db
          .prepare(
            `UPDATE variants SET dirty_since = MIN(COALESCE(variants.dirty_since, f.first_at), f.first_at)
             FROM (SELECT variant_id, MIN(observed_at) AS first_at FROM observations
                   WHERE installation_id IN (SELECT value FROM json_each(?)) GROUP BY variant_id) AS f
             WHERE variants.id = f.variant_id`,
          )
          .bind(JSON.stringify(eligibilityChanged)),
      );
    await this.db.batch(statements);
  }
}
