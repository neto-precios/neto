import type { ProductRef } from "@neto/shared";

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
}
