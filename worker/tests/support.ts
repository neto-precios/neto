import { env } from "cloudflare:test";
import type { Clock, IdGenerator } from "@neto/shared";
import { D1Repository } from "../src/adapters/d1-repository.ts";
import type { Deps } from "../src/deps.ts";
import { createApp } from "../src/index.ts";

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export const T0 = Date.UTC(2026, 10, 1);

export class FakeClock implements Clock {
  constructor(public current: number) {}
  now(): number {
    return this.current;
  }
  advance(ms: number): void {
    this.current += ms;
  }
}

export class SequentialIds implements IdGenerator {
  private n = 0;
  next(): string {
    this.n += 1;
    return `ID${String(this.n).padStart(8, "0")}`;
  }
}

export type TestDeps = Omit<Deps, "clock"> & { clock: FakeClock };

export function testDeps(clock = new FakeClock(T0)): TestDeps {
  return { clock, ids: new SequentialIds(), repo: new D1Repository(env.DB), env };
}

export function testApp(deps: TestDeps = testDeps()) {
  const app = createApp(() => deps);
  return {
    deps,
    get: (path: string, init: RequestInit = {}) => app.request(path, init, env),
    post: (path: string, body: unknown, headers: Record<string, string> = {}) =>
      app.request(
        path,
        {
          method: "POST",
          body: JSON.stringify(body),
          headers: { "Content-Type": "application/json", ...headers },
        },
        env,
      ),
  };
}

export const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Inserta producto, variante y puntos directamente (sin pasar por la ingesta). */
export async function seedPoints(
  variantId: string,
  points: Array<{ at: number; minor: number; support?: string; installations?: number }>,
  version = 0,
): Promise<void> {
  const [site, kind, mlId, key] = variantId.split(":");
  const productId = `${site}:${kind}:${mlId}`;
  const statements = [
    env.DB.prepare(
      "INSERT OR IGNORE INTO products (id, site_id, kind, ml_id, created_at) VALUES (?, ?, ?, ?, 0)",
    ).bind(productId, site, kind, mlId),
    env.DB.prepare(
      "INSERT OR IGNORE INTO variants (id, product_id, variant_key, version) VALUES (?, ?, ?, ?)",
    ).bind(variantId, productId, key, version),
    ...points.map((p) =>
      env.DB.prepare(
        `INSERT INTO price_points (variant_id, day, price_minor, currency, support, independent_installations, first_seen_at, last_seen_at)
         VALUES (?, ?, ?, 'MXN', ?, ?, ?, ?)`,
      ).bind(
        variantId,
        dayOf(p.at),
        p.minor,
        p.support ?? "corroborated",
        p.installations ?? 3,
        p.at,
        p.at,
      ),
    ),
  ];
  await env.DB.batch(statements);
}

export const ADMIN = { Authorization: "Bearer test-admin-token" };

let installationSeq = 0;

/** UUID v4 válido y determinista para pruebas. */
export function uuid(n = ++installationSeq): string {
  const hex = n.toString(16).padStart(12, "0");
  return `00000000-0000-4000-8000-${hex}`;
}

/** Crea una instalación ya habilitada (sin esperar 72 h). */
export async function eligibleInstallation(
  id = uuid(),
  createdAt = T0 - 10 * DAY,
): Promise<string> {
  await env.DB.prepare(
    `INSERT INTO installations (id, created_at, active_days, matches, discrepancies, trust_score, eligible, status, trust_updated_at)
     VALUES (?, ?, 5, 0, 0, 0, 1, 'active', ?)`,
  )
    .bind(id, createdAt, createdAt)
    .run();
  return id;
}

export function observationBody(
  installationId: string,
  clientObservedAt: number,
  overrides: Record<string, unknown> = {},
) {
  return {
    installationId,
    clientObservedAt,
    product: {
      siteId: "MLM",
      kind: "catalog",
      mlId: "MLM47104346",
      linkedItemId: "MLM2730689123",
      linkedCatalogId: null,
    },
    variant: { key: "MLM51032045", attributes: { Color: "Graphite" } },
    price: { minor: 709900, currency: "MXN" },
    context: {
      title: "Samsung Galaxy A56 5g Dual Sim 256 Gb Awesome Graphite 8 Gb Ram",
      sellerId: "3129505507",
      advertisedPrevious: { minor: 999900, currency: "MXN" },
      discountLabel: "29% OFF",
      availability: "in_stock",
    },
    parserVersion: "1.0.0",
    extensionVersion: "0.1.0",
    ...overrides,
  };
}

export const VARIANT_A = "MLM:catalog:MLM47104346:MLM51032045";

export async function rows<T = Record<string, unknown>>(
  sql: string,
  ...binds: unknown[]
): Promise<T[]> {
  return (
    await env.DB.prepare(sql)
      .bind(...binds)
      .all<T>()
  ).results;
}
