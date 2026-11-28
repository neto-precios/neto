import { applyD1Migrations, env } from "cloudflare:test";
import { beforeEach } from "vitest";

// Cada archivo parte de una D1 local con todas las migraciones; cada prueba, de tablas vacías.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

// Orden de hijos a padres por las claves foráneas.
const TABLES = [
  "price_points",
  "verifications",
  "observations",
  "variants",
  "products",
  "installations",
  "net_groups",
  "net_salts",
  "extraction_failures",
];

beforeEach(async () => {
  await env.DB.batch(TABLES.map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
});
