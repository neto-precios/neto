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

export function testDeps(clock = new FakeClock(T0)): Deps {
  return { clock, ids: new SequentialIds(), repo: new D1Repository(env.DB), env };
}

export function testApp(deps: Deps = testDeps()) {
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
