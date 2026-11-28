import type { VerificationRequest } from "@neto/shared";

/**
 * Fuente de verificaciones de precio (R14). v1 solo tiene la manual: una persona del equipo abre la
 * página real y registra lo que ve. La automática por API queda pendiente de la pregunta abierta 2;
 * cuando exista, será otra implementación de esta interfaz con `method = "api"`.
 */
export interface Verifier {
  readonly method: "manual" | "api";
  record(verification: VerificationRequest): Promise<string>;
}

export class ManualVerifier implements Verifier {
  readonly method = "manual" as const;

  constructor(
    private readonly db: D1Database,
    private readonly nextId: () => string,
  ) {}

  /** Inserta la verificación y marca la variante para recálculo desde `checkedAt`. */
  async record(v: VerificationRequest): Promise<string> {
    const id = this.nextId();
    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO verifications (id, variant_id, price_minor, currency, checked_at, result, method, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          v.variantId,
          v.price.minor,
          v.price.currency,
          v.checkedAt,
          v.result,
          this.method,
          v.note,
        ),
      this.db
        .prepare(
          "UPDATE variants SET dirty_since = MIN(COALESCE(dirty_since, ?1), ?1) WHERE id = ?2",
        )
        .bind(v.checkedAt, v.variantId),
    ]);
    return id;
  }
}
