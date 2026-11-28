import { computeTrust, type ExtractionFailureRequest } from "@neto/shared";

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
}
