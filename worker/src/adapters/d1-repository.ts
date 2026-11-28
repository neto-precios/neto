import type { HistoryPoint, ProductRef, Support } from "@neto/shared";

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
