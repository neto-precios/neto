import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { D1Repository } from "../../src/adapters/d1-repository.ts";

const repo = () => new D1Repository(env.DB);

const catalog = {
  siteId: "MLM",
  kind: "catalog",
  mlId: "MLM123456",
  linkedItemId: null,
  linkedCatalogId: null,
} as const;

describe("migraciones", () => {
  it("crean todas las tablas del modelo de datos", async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'd1_%' AND name <> 'sqlite_sequence' ORDER BY name",
    ).all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual([
      "extraction_failures",
      "installations",
      "net_groups",
      "net_salts",
      "observations",
      "price_points",
      "products",
      "variants",
      "verifications",
    ]);
  });

  it("rechazan un precio de 0 en observaciones", async () => {
    await repo().upsertProduct(catalog, 1);
    await repo().upsertVariant("MLM:catalog:MLM123456", "default", null);
    const insert = env.DB.prepare(
      `INSERT INTO observations (id, variant_id, observed_at, client_observed_at, price_minor, currency,
        title, availability, parser_version, extension_version)
       VALUES ('o1', 'MLM:catalog:MLM123456:default', 1, 1, 0, 'MXN', 't', 'in_stock', '1', '1')`,
    );
    await expect(insert.run()).rejects.toThrow();
  });
});

describe("upsertProduct", () => {
  it("crea el producto con el ID compuesto", async () => {
    const id = await repo().upsertProduct(catalog, 1000);
    expect(id).toBe("MLM:catalog:MLM123456");
    const row = await env.DB.prepare("SELECT * FROM products WHERE id = ?").bind(id).first();
    expect(row).toMatchObject({
      site_id: "MLM",
      kind: "catalog",
      ml_id: "MLM123456",
      created_at: 1000,
    });
  });

  it("es idempotente y conserva los IDs vinculados ya conocidos", async () => {
    await repo().upsertProduct({ ...catalog, linkedItemId: "MLM987" }, 1000);
    await repo().upsertProduct(catalog, 2000);
    await repo().upsertProduct({ ...catalog, linkedCatalogId: "MLM555" }, 3000);
    const { results } = await env.DB.prepare("SELECT * FROM products").all();
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      linked_item_id: "MLM987",
      linked_catalog_id: "MLM555",
      created_at: 1000,
    });
  });
});

describe("upsertVariant", () => {
  it("crea la variante con versión 0 y es idempotente", async () => {
    const productId = await repo().upsertProduct(catalog, 1000);
    const first = await repo().upsertVariant(productId, "MLM123457", { Color: "Azul" });
    const second = await repo().upsertVariant(productId, "MLM123457", null);
    expect(first).toBe("MLM:catalog:MLM123456:MLM123457");
    expect(second).toBe(first);
    const { results } = await env.DB.prepare("SELECT * FROM variants").all();
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      product_id: productId,
      variant_key: "MLM123457",
      attributes_json: '{"Color":"Azul"}',
      version: 0,
      dirty_since: null,
    });
  });
});
