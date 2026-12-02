import {
  computeTrust,
  type ExtractionFailureRequest,
  type VerificationCandidate,
} from "@neto/shared";

// Acceso a D1 de las operaciones del equipo (/admin) y de la telemetría agregada (R20).

export interface ExtractionFailureCount {
  day: string;
  siteId: string;
  pageKind: string;
  reason: string;
  parserVersion: string;
  extensionVersion: string;
  count: number;
}

export class AdminStore {
  constructor(private readonly db: D1Database) {}

  /** Devuelve `false` si la instalación no existe. */
  async exclude(id: string, reason: string, now: number): Promise<boolean> {
    const result = await this.db
      .prepare(
        "UPDATE installations SET status = 'excluded', eligible = 0, excluded_at = ?, excluded_reason = ? WHERE id = ?",
      )
      .bind(now, reason, id)
      .run();
    return result.meta.changes > 0;
  }

  /** Revierte la exclusión y recalcula la habilitación con los contadores guardados. */
  async restore(id: string, now: number): Promise<boolean> {
    const row = await this.db
      .prepare(
        "SELECT created_at, active_days, matches, discrepancies FROM installations WHERE id = ?",
      )
      .bind(id)
      .first<{ created_at: number; active_days: number; matches: number; discrepancies: number }>();
    if (!row) return false;
    const { eligible } = computeTrust(
      {
        createdAt: row.created_at,
        activeDays: row.active_days,
        matches: row.matches,
        discrepancies: row.discrepancies,
        excluded: false,
      },
      now,
    );
    await this.db
      .prepare(
        "UPDATE installations SET status = 'active', excluded_at = NULL, excluded_reason = NULL, eligible = ? WHERE id = ?",
      )
      .bind(eligible ? 1 : 0, id)
      .run();
    return true;
  }

  async incrementExtractionFailure(failure: ExtractionFailureRequest, day: string): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO extraction_failures (day, site_id, page_kind, reason, parser_version, extension_version, count)
         VALUES (?, ?, ?, ?, ?, ?, 1)
         ON CONFLICT (day, site_id, page_kind, reason, parser_version, extension_version) DO UPDATE SET count = count + 1`,
      )
      .bind(
        day,
        failure.siteId,
        failure.pageKind,
        failure.reason,
        failure.parserVersion,
        failure.extensionVersion,
      )
      .run();
  }

  async extractionFailuresSince(day: string): Promise<ExtractionFailureCount[]> {
    const { results } = await this.db
      .prepare(
        `SELECT day, site_id, page_kind, reason, parser_version, extension_version, count FROM extraction_failures
         WHERE day >= ? ORDER BY day DESC, count DESC`,
      )
      .bind(day)
      .all<{
        day: string;
        site_id: string;
        page_kind: string;
        reason: string;
        parser_version: string;
        extension_version: string;
        count: number;
      }>();
    return results.map((r) => ({
      day: r.day,
      siteId: r.site_id,
      pageKind: r.page_kind,
      reason: r.reason,
      parserVersion: r.parser_version,
      extensionVersion: r.extension_version,
      count: r.count,
    }));
  }

  async variantExists(variantId: string): Promise<boolean> {
    return (
      (await this.db
        .prepare("SELECT 1 AS hit FROM variants WHERE id = ?")
        .bind(variantId)
        .first()) !== null
    );
  }

  /**
   * Observaciones recientes aún sin verificar, con los rasgos que usa `prioritizeVerification` (R14).
   * "Cambiaría un veredicto": su precio coincide (±1 %) con un precio anterior anunciado de la variante.
   */
  async verificationCandidates(now: number, maxCandidates: number): Promise<QueueCandidate[]> {
    const { results } = await this.db
      .prepare(
        `SELECT o.id, o.variant_id, o.price_minor, o.currency, o.observed_at, o.status,
                v.last_corroborated_price_minor AS last_minor, i.created_at AS installation_created_at,
                EXISTS (
                  SELECT 1 FROM observations a
                  WHERE a.variant_id = o.variant_id AND a.advertised_previous_minor IS NOT NULL AND a.observed_at >= ?2
                    AND ABS(a.advertised_previous_minor - o.price_minor) * 100 <= MAX(a.advertised_previous_minor, o.price_minor)
                ) AS matches_reference
         FROM observations o
         JOIN variants v ON v.id = o.variant_id
         LEFT JOIN installations i ON i.id = o.installation_id
         WHERE o.status IN ('unconfirmed', 'corroborated') AND o.observed_at >= ?1
         ORDER BY o.observed_at DESC LIMIT ?3`,
      )
      .bind(now - 7 * DAY_MS, now - 90 * DAY_MS, maxCandidates)
      .all<CandidateRow>();
    return results.map((r) => ({
      observationId: r.id,
      variantId: r.variant_id,
      price: { minor: r.price_minor, currency: r.currency },
      observedAt: r.observed_at,
      status: r.status,
      wouldChangeVerdict: r.matches_reference === 1,
      deviationFromLastCorroborated: r.last_minor
        ? Math.abs(r.price_minor - r.last_minor) / r.last_minor
        : 0,
      installationAgeMs:
        r.installation_created_at === null
          ? Number.POSITIVE_INFINITY
          : now - r.installation_created_at,
    }));
  }
}

const DAY_MS = 86_400_000;

export interface QueueCandidate extends VerificationCandidate {
  variantId: string;
  price: { minor: number; currency: string };
  observedAt: number;
  status: string;
}

interface CandidateRow {
  id: string;
  variant_id: string;
  price_minor: number;
  currency: string;
  observed_at: number;
  status: string;
  last_minor: number | null;
  installation_created_at: number | null;
  matches_reference: number;
}
