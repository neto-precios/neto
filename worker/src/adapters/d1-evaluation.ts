import type {
  HistoryPoint,
  Money,
  ObservationStatus,
  ProductKind,
  StatusReason,
} from "@neto/shared";

// Acceso a D1 del recálculo de estados (R10), la confianza (R11) y la retención (R9).

const CONFIRMED = "('corroborated', 'verified')";

export interface DirtyVariant {
  id: string;
  dirtySince: number;
  productId: string;
  kind: ProductKind;
  canonicalTitle: string | null;
  knownSellerId: string | null;
}

export interface StoredObservation {
  id: string;
  installationId: string | null;
  netGroup: string | null;
  observedAt: number;
  price: Money;
  title: string;
  sellerId: string | null;
  eligible: boolean;
  excluded: boolean;
}

export interface SavedEvaluation {
  id: string;
  status: ObservationStatus;
  reason: StatusReason | null;
  independentCount: number;
}

export interface RecomputeResult {
  variantId: string;
  dirtySinceRead: number;
  evaluations: SavedEvaluation[];
  fromDay: string;
  points: HistoryPoint[];
  lastConfirmed: { minor: number; at: number } | null;
  now: number;
}

export class EvaluationStore {
  constructor(private readonly db: D1Database) {}

  async listDirtyVariants(limit: number): Promise<DirtyVariant[]> {
    const { results } = await this.db
      .prepare(
        `SELECT v.id, v.dirty_since, p.id AS product_id, p.kind, p.canonical_title, p.known_seller_id
         FROM variants v JOIN products p ON p.id = v.product_id
         WHERE v.dirty_since IS NOT NULL ORDER BY v.dirty_since LIMIT ?`,
      )
      .bind(limit)
      .all<{
        id: string;
        dirty_since: number;
        product_id: string;
        kind: ProductKind;
        canonical_title: string | null;
        known_seller_id: string | null;
      }>();
    return results.map((r) => ({
      id: r.id,
      dirtySince: r.dirty_since,
      productId: r.product_id,
      kind: r.kind,
      canonicalTitle: r.canonical_title,
      knownSellerId: r.known_seller_id,
    }));
  }

  async observationsSince(variantId: string, since: number): Promise<StoredObservation[]> {
    const { results } = await this.db
      .prepare(
        `SELECT o.id, o.installation_id, o.net_group, o.observed_at, o.price_minor, o.currency, o.title, o.seller_id,
                COALESCE(i.eligible, 0) AS eligible, COALESCE(i.status, 'active') AS installation_status
         FROM observations o LEFT JOIN installations i ON i.id = o.installation_id
         WHERE o.variant_id = ? AND o.observed_at >= ? ORDER BY o.observed_at, o.id`,
      )
      .bind(variantId, since)
      .all<ObservationRow>();
    return results.map(toStoredObservation);
  }

  async lastConfirmedBefore(variantId: string, before: number): Promise<Money | null> {
    const row = await this.db
      .prepare(
        `SELECT price_minor, currency FROM observations
         WHERE variant_id = ? AND status IN ${CONFIRMED} AND observed_at < ? ORDER BY observed_at DESC LIMIT 1`,
      )
      .bind(variantId, before)
      .first<{ price_minor: number; currency: string }>();
    return row ? { minor: row.price_minor, currency: row.currency } : null;
  }

  async verificationsSince(variantId: string, since: number) {
    const { results } = await this.db
      .prepare(
        "SELECT checked_at, price_minor, currency, result FROM verifications WHERE variant_id = ? AND checked_at >= ?",
      )
      .bind(variantId, since)
      .all<{
        checked_at: number;
        price_minor: number;
        currency: string;
        result: "confirmed" | "contradicted";
      }>();
    return results.map((v) => ({
      checkedAt: v.checked_at,
      price: { minor: v.price_minor, currency: v.currency },
      result: v.result,
    }));
  }

  /** Guarda estados, regenera los puntos desde `fromDay` y deja la variante al día (si nadie la ensució mientras tanto). */
  async saveRecompute(r: RecomputeResult): Promise<void> {
    const statements = [
      ...r.evaluations.map((e) =>
        this.db
          .prepare(
            "UPDATE observations SET status = ?, status_reason = ?, independent_count = ?, evaluated_at = ? WHERE id = ?",
          )
          .bind(e.status, e.reason, e.independentCount, r.now, e.id),
      ),
      this.db
        .prepare("DELETE FROM price_points WHERE variant_id = ? AND day >= ?")
        .bind(r.variantId, r.fromDay),
      ...r.points.map((p) =>
        this.db
          .prepare(
            `INSERT INTO price_points (variant_id, day, price_minor, currency, support, independent_installations, first_seen_at, last_seen_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            r.variantId,
            p.day,
            p.price.minor,
            p.price.currency,
            p.support,
            p.independentInstallations,
            p.firstSeenAt,
            p.lastSeenAt,
          ),
      ),
      this.db
        .prepare(
          `UPDATE variants SET version = version + 1,
             last_corroborated_price_minor = COALESCE(?1, last_corroborated_price_minor),
             last_corroborated_at = COALESCE(?2, last_corroborated_at),
             dirty_since = CASE WHEN dirty_since = ?3 THEN NULL ELSE dirty_since END
           WHERE id = ?4`,
        )
        .bind(
          r.lastConfirmed?.minor ?? null,
          r.lastConfirmed?.at ?? null,
          r.dirtySinceRead,
          r.variantId,
        ),
    ];
    await this.db.batch(statements);
  }

  /** Título y vendedor más frecuentes entre las observaciones confirmadas del producto (R13). */
  async refreshProductContext(productId: string, kind: ProductKind): Promise<void> {
    const mostFrequent = (column: string) =>
      `(SELECT o.${column} FROM observations o JOIN variants v ON v.id = o.variant_id
        WHERE v.product_id = ?1 AND o.status IN ${CONFIRMED} AND o.${column} IS NOT NULL
        GROUP BY o.${column} ORDER BY COUNT(*) DESC, MAX(o.observed_at) DESC LIMIT 1)`;
    await this.db
      .prepare(
        `UPDATE products SET canonical_title = COALESCE(${mostFrequent("title")}, canonical_title),
           known_seller_id = CASE WHEN ?2 = 'item' THEN COALESCE(${mostFrequent("seller_id")}, known_seller_id) ELSE NULL END
         WHERE id = ?1`,
      )
      .bind(productId, kind)
      .run();
  }

  // --- Confianza ---

  async installationsForTrust(limit: number) {
    const { results } = await this.db
      .prepare(
        "SELECT id, created_at, status, eligible FROM installations ORDER BY trust_updated_at, id LIMIT ?",
      )
      .bind(limit)
      .all<{ id: string; created_at: number; status: "active" | "excluded"; eligible: number }>();
    return results;
  }

  async ownObservations(installationId: string) {
    const { results } = await this.db
      .prepare(
        "SELECT variant_id, observed_at, price_minor, currency, status, independent_count FROM observations WHERE installation_id = ?",
      )
      .bind(installationId)
      .all<{
        variant_id: string;
        observed_at: number;
        price_minor: number;
        currency: string;
        status: ObservationStatus;
        independent_count: number;
      }>();
    return results;
  }

  async confirmedPricesNear(
    variantId: string,
    from: number,
    to: number,
  ): Promise<Array<{ price: Money; at: number }>> {
    const { results } = await this.db
      .prepare(
        `SELECT price_minor, currency, observed_at FROM observations
         WHERE variant_id = ? AND status IN ${CONFIRMED} AND observed_at BETWEEN ? AND ?`,
      )
      .bind(variantId, from, to)
      .all<{ price_minor: number; currency: string; observed_at: number }>();
    return results.map((r) => ({
      price: { minor: r.price_minor, currency: r.currency },
      at: r.observed_at,
    }));
  }

  async saveTrust(
    id: string,
    t: {
      activeDays: number;
      matches: number;
      discrepancies: number;
      trustScore: number;
      eligible: boolean;
    },
    now: number,
  ): Promise<void> {
    await this.db
      .prepare(
        `UPDATE installations SET active_days = ?, matches = ?, discrepancies = ?, trust_score = ?, eligible = ?, trust_updated_at = ?
         WHERE id = ?`,
      )
      .bind(t.activeDays, t.matches, t.discrepancies, t.trustScore, t.eligible ? 1 : 0, now, id)
      .run();
  }

  // --- Retención ---

  async anonymizeBefore(cutoff: number): Promise<void> {
    await this.db
      .prepare(
        "UPDATE observations SET installation_id = NULL, net_group = NULL WHERE observed_at < ? AND (installation_id IS NOT NULL OR net_group IS NOT NULL)",
      )
      .bind(cutoff)
      .run();
  }

  async deleteBefore(cutoff: number): Promise<void> {
    await this.db.prepare("DELETE FROM observations WHERE observed_at < ?").bind(cutoff).run();
  }
}

interface ObservationRow {
  id: string;
  installation_id: string | null;
  net_group: string | null;
  observed_at: number;
  price_minor: number;
  currency: string;
  title: string;
  seller_id: string | null;
  eligible: number;
  installation_status: "active" | "excluded";
}

const toStoredObservation = (r: ObservationRow): StoredObservation => ({
  id: r.id,
  installationId: r.installation_id,
  netGroup: r.net_group,
  observedAt: r.observed_at,
  price: { minor: r.price_minor, currency: r.currency },
  title: r.title,
  sellerId: r.seller_id,
  eligible: r.eligible === 1,
  excluded: r.installation_status === "excluded",
});
