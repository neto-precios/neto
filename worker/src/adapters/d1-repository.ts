import {
  type HistoryPoint,
  type LatestVariant,
  type ObservationRequest,
  type ProductRef,
  type Support,
  withinTolerance,
} from "@neto/shared";

export const productIdOf = (p: Pick<ProductRef, "siteId" | "kind" | "mlId">): string =>
  `${p.siteId}:${p.kind}:${p.mlId}`;

export const variantIdOf = (productId: string, variantKey: string): string =>
  `${productId}:${variantKey}`;

/** Único punto de acceso a D1: el resto del Worker no escribe SQL. */
export class D1Repository {
  constructor(private readonly db: D1Database) {}

  /** Crea el producto o completa los IDs vinculados que aún no se conocían. */
  async upsertProduct(product: ProductRef, now: number): Promise<string> {
    const id = productIdOf(product);
    await this.db
      .prepare(
        `INSERT INTO products (id, site_id, kind, ml_id, linked_item_id, linked_catalog_id, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT (id) DO UPDATE SET
           linked_item_id = COALESCE(products.linked_item_id, excluded.linked_item_id),
           linked_catalog_id = COALESCE(products.linked_catalog_id, excluded.linked_catalog_id)`,
      )
      .bind(
        id,
        product.siteId,
        product.kind,
        product.mlId,
        product.linkedItemId,
        product.linkedCatalogId,
        now,
      )
      .run();
    return id;
  }

  async upsertVariant(
    productId: string,
    variantKey: string,
    attributes: Record<string, string> | null,
  ): Promise<string> {
    const id = variantIdOf(productId, variantKey);
    await this.db
      .prepare(
        `INSERT INTO variants (id, product_id, variant_key, attributes_json, version)
         VALUES (?1, ?2, ?3, ?4, 0)
         ON CONFLICT (id) DO UPDATE SET
           attributes_json = COALESCE(excluded.attributes_json, variants.attributes_json)`,
      )
      .bind(id, productId, variantKey, attributes ? JSON.stringify(attributes) : null)
      .run();
    return id;
  }

  /** Registra la instalación la primera vez que envía algo; empieza sin habilitar (R11). */
  async ensureInstallation(id: string, now: number): Promise<void> {
    await this.db
      .prepare(
        "INSERT OR IGNORE INTO installations (id, created_at, trust_updated_at) VALUES (?, ?, ?)",
      )
      .bind(id, now, now)
      .run();
  }

  /** Misma instalación + variante + precio en la ventana (FR-011). */
  async hasRecentDuplicate(
    installationId: string,
    variantId: string,
    priceMinor: number,
    since: number,
  ): Promise<boolean> {
    const row = await this.db
      .prepare(
        "SELECT 1 AS hit FROM observations WHERE installation_id = ? AND variant_id = ? AND price_minor = ? AND observed_at >= ? LIMIT 1",
      )
      .bind(installationId, variantId, priceMinor, since)
      .first();
    return row !== null;
  }

  /** Inserta la observación como `unconfirmed` y marca la variante para recálculo (R10). */
  async insertObservation(observation: NewObservation): Promise<void> {
    const { request: r } = observation;
    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO observations (id, variant_id, installation_id, net_group, observed_at, client_observed_at,
             price_minor, currency, title, seller_id, advertised_previous_minor, discount_label, availability,
             parser_version, extension_version)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          observation.id,
          observation.variantId,
          r.installationId,
          observation.netGroup,
          observation.observedAt,
          r.clientObservedAt,
          r.price.minor,
          r.price.currency,
          r.context.title,
          r.context.sellerId,
          r.context.advertisedPrevious?.minor ?? null,
          r.context.discountLabel,
          r.context.availability,
          r.parserVersion,
          r.extensionVersion,
        ),
      this.markDirtyStatement(observation.variantId, observation.observedAt),
    ]);
  }

  markDirtyStatement(variantId: string, since: number): D1PreparedStatement {
    return this.db
      .prepare("UPDATE variants SET dirty_since = MIN(COALESCE(dirty_since, ?1), ?1) WHERE id = ?2")
      .bind(since, variantId);
  }

  /** Marca para recálculo todas las variantes de una instalación desde su primera observación en cada una. */
  async markInstallationVariantsDirty(installationId: string): Promise<void> {
    await this.db
      .prepare(
        `UPDATE variants SET dirty_since = MIN(COALESCE(variants.dirty_since, f.first_at), f.first_at)
         FROM (SELECT variant_id, MIN(observed_at) AS first_at FROM observations WHERE installation_id = ? GROUP BY variant_id) AS f
         WHERE variants.id = f.variant_id`,
      )
      .bind(installationId)
      .run();
  }

  /**
   * Último precio confirmado de cada variante y el anterior distinto (fuera de ±1 %), desde
   * `price_points`. Solo corroborados o verificados (FR-017).
   */
  async readLatest(variantIds: readonly string[], since: string): Promise<LatestVariant[]> {
    const placeholders = variantIds.map(() => "?").join(", ");
    const { results } = await this.db
      .prepare(
        `SELECT variant_id, price_minor, currency, support, last_seen_at FROM price_points
         WHERE variant_id IN (${placeholders}) AND support IN ('corroborated', 'verified') AND day >= ?
         ORDER BY last_seen_at DESC`,
      )
      .bind(...variantIds, since)
      .all<{
        variant_id: string;
        price_minor: number;
        currency: string;
        support: "corroborated" | "verified";
        last_seen_at: number;
      }>();
    return variantIds.map((variantId) => {
      const own = results.filter((r) => r.variant_id === variantId);
      const [last] = own;
      if (!last) return { variantId, latest: null, previous: null };
      const price = { minor: last.price_minor, currency: last.currency };
      const before = own.find(
        (r) => !withinTolerance({ minor: r.price_minor, currency: r.currency }, price),
      );
      return {
        variantId,
        latest: { price, at: last.last_seen_at, support: last.support },
        previous: before
          ? {
              price: { minor: before.price_minor, currency: before.currency },
              at: before.last_seen_at,
            }
          : null,
      };
    });
  }

  /** Versión de la variante (clave de caché) o `null` si no existe. */
  async variantVersion(variantId: string): Promise<number | null> {
    const row = await this.db
      .prepare("SELECT version FROM variants WHERE id = ?")
      .bind(variantId)
      .first<{ version: number }>();
    return row?.version ?? null;
  }

  /** Lee lo que sirve `GET /v1/history`: solo la tabla derivada `price_points` y la variante. */
  async readHistory(variantId: string): Promise<StoredHistory | null> {
    const variant = await this.db
      .prepare(
        "SELECT version, last_corroborated_price_minor, last_corroborated_at FROM variants WHERE id = ?",
      )
      .bind(variantId)
      .first<VariantRow>();
    if (!variant) return null;
    const { results } = await this.db
      .prepare(
        `SELECT day, price_minor, currency, support, independent_installations, first_seen_at, last_seen_at
         FROM price_points WHERE variant_id = ? ORDER BY day, last_seen_at, price_minor`,
      )
      .bind(variantId)
      .all<PricePointRow>();
    return {
      version: variant.version,
      lastCorroboratedMinor: variant.last_corroborated_price_minor,
      lastCorroboratedAt: variant.last_corroborated_at,
      points: results.map(toHistoryPoint),
    };
  }
}

export interface StoredHistory {
  version: number;
  lastCorroboratedMinor: number | null;
  lastCorroboratedAt: number | null;
  points: HistoryPoint[];
}

interface VariantRow {
  version: number;
  last_corroborated_price_minor: number | null;
  last_corroborated_at: number | null;
}

interface PricePointRow {
  day: string;
  price_minor: number;
  currency: string;
  support: Support;
  independent_installations: number;
  first_seen_at: number;
  last_seen_at: number;
}

const toHistoryPoint = (row: PricePointRow): HistoryPoint => ({
  day: row.day,
  price: { minor: row.price_minor, currency: row.currency },
  support: row.support,
  independentInstallations: row.independent_installations,
  firstSeenAt: row.first_seen_at,
  lastSeenAt: row.last_seen_at,
});

export interface NewObservation {
  id: string;
  variantId: string;
  netGroup: string;
  observedAt: number;
  request: ObservationRequest;
}
