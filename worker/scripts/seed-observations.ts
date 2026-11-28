// Inserta N observaciones de instalaciones ya habilitadas a un precio dado para una variante de la
// D1 local, y marca la variante para recálculo (quickstart 4.10). Las instalaciones se crean con más
// de 72 h de antigüedad y redes distintas para que corroboren entre sí.
//
// Uso: tsx scripts/seed-observations.ts <variantId> <precioEnCentavos> [n=3] [--persist-to <dir>]
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const persistIndex = args.indexOf("--persist-to");
const persistTo = persistIndex >= 0 ? args.splice(persistIndex, 2)[1] : undefined;
const [variantId, priceArg, countArg = "3"] = args;
if (!variantId || !priceArg || !/^\d+$/.test(priceArg) || !/^\d+$/.test(countArg)) {
  throw new Error(
    "Uso: tsx scripts/seed-observations.ts <variantId> <precioEnCentavos> [n] [--persist-to <dir>]",
  );
}

const now = Date.now();
const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;
const statements: string[] = [];
for (let i = 0; i < Number(countArg); i++) {
  const installation = randomUUID();
  const createdAt = now - 10 * 86_400_000;
  statements.push(
    `INSERT INTO installations (id, created_at, active_days, eligible, status, trust_updated_at) VALUES (${quote(installation)}, ${createdAt}, 5, 1, 'active', ${createdAt});`,
    `INSERT INTO observations (id, variant_id, installation_id, net_group, observed_at, client_observed_at, price_minor, currency, title, availability, parser_version, extension_version)
     VALUES (${quote(`SEED${randomUUID()}`)}, ${quote(variantId)}, ${quote(installation)}, ${quote(`seed-net-${randomUUID()}`)}, ${now}, ${now}, ${priceArg}, 'MXN', 'Semilla', 'in_stock', 'seed', 'seed');`,
  );
}
statements.push(
  `UPDATE variants SET dirty_since = MIN(COALESCE(dirty_since, ${now}), ${now}) WHERE id = ${quote(variantId)};`,
);

const file = path.join(mkdtempSync(path.join(tmpdir(), "neto-seed-")), "seed.sql");
writeFileSync(file, statements.join("\n"));
const persist = persistTo ? ["--persist-to", persistTo] : [];
execFileSync("npx", ["wrangler", "d1", "execute", "neto", "--local", ...persist, "--file", file], {
  cwd: path.resolve(import.meta.dirname, ".."),
  stdio: "inherit",
});
console.info(
  `Insertadas ${countArg} observaciones a ${priceArg} para ${variantId}; espera al recálculo (cron de cada minuto).`,
);
