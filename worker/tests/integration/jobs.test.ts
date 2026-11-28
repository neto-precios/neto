import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { runJobs } from "../../src/scheduled.ts";
import { applyRetention } from "../../src/services/retention.ts";
import { recomputeTrust, TRUST_JOB_MAX_QUERIES } from "../../src/services/trust-job.ts";
import {
  DAY,
  FakeClock,
  HOUR,
  observationBody,
  rows,
  T0,
  testApp,
  testDeps,
  uuid,
  VARIANT_A,
} from "../support.ts";

async function submitAt(api: ReturnType<typeof testApp>, installation: string, ip: string) {
  const response = await api.post(
    "/v1/observations",
    observationBody(installation, api.deps.clock.now()),
    {
      "CF-Connecting-IP": ip,
    },
  );
  expect(response.status).toBe(202);
}

describe("trabajo de confianza", () => {
  it("habilita una instalación con ≥ 72 h y 2 días activos y marca sucias sus variantes", async () => {
    const api = testApp();
    const installation = uuid();
    await submitAt(api, installation, "203.0.113.1");
    api.deps.clock.advance(DAY);
    await api.post(
      "/v1/observations",
      observationBody(installation, api.deps.clock.now(), {
        variant: { key: "OTRA", attributes: null },
      }),
      { "CF-Connecting-IP": "203.0.113.1" },
    );
    await env.DB.prepare("UPDATE variants SET dirty_since = NULL").run();

    api.deps.clock.advance(HOUR);
    await recomputeTrust(api.deps);
    expect(await rows("SELECT eligible, active_days FROM installations")).toEqual([
      { eligible: 0, active_days: 2 },
    ]);
    expect(await rows("SELECT id FROM variants WHERE dirty_since IS NOT NULL")).toEqual([]);

    api.deps.clock.advance(2 * DAY);
    await recomputeTrust(api.deps);
    expect(await rows("SELECT eligible, trust_score FROM installations")).toEqual([
      { eligible: 1, trust_score: 0 },
    ]);
    expect(await rows("SELECT id, dirty_since FROM variants ORDER BY id")).toEqual([
      { id: VARIANT_A, dirty_since: T0 },
      { id: "MLM:catalog:MLM47104346:OTRA", dirty_since: T0 + DAY },
    ]);
  });

  it("las observaciones descartadas restan confianza y pueden deshabilitar", async () => {
    const api = testApp();
    const installation = uuid();
    await submitAt(api, installation, "203.0.113.1");
    await env.DB.prepare("UPDATE installations SET created_at = ?, eligible = 1")
      .bind(T0 - 10 * DAY)
      .run();
    await env.DB.prepare(
      "UPDATE observations SET status = 'discarded', status_reason = 'context_mismatch'",
    ).run();
    api.deps.clock.advance(DAY);
    await submitAt(api, installation, "203.0.113.1");
    await recomputeTrust(api.deps);
    expect(await rows("SELECT discrepancies, trust_score, eligible FROM installations")).toEqual([
      { discrepancies: 1, trust_score: -3, eligible: 0 },
    ]);
  });
});

/** D1 que cuenta las sentencias preparadas (cota superior de las consultas ejecutadas). */
function countingDb(db: D1Database): { db: D1Database; count: () => number } {
  let prepared = 0;
  const proxy = new Proxy(db, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if (prop === "prepare")
        return (sql: string) => {
          prepared++;
          return target.prepare(sql);
        };
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return { db: proxy, count: () => prepared };
}

describe("trabajo de confianza: presupuesto de consultas", () => {
  it("hace un número fijo de consultas sin importar cuántas instalaciones u observaciones haya", async () => {
    const api = testApp();
    const installations = Array.from({ length: 12 }, () => uuid());
    for (const [n, installation] of installations.entries())
      await submitAt(api, installation, `203.0.${n}.1`);
    // Una observación confirmada a otro precio, dentro de ±1 h: las demás (sin confirmar) discrepan.
    const [confirmed] = installations;
    await env.DB.prepare(
      "UPDATE observations SET status = 'corroborated', price_minor = price_minor / 2 WHERE installation_id = ?",
    )
      .bind(confirmed)
      .run();
    // Las instalaciones antiguas pasan a habilitadas: también se marcan sucias sus variantes.
    await env.DB.prepare("UPDATE installations SET created_at = ?")
      .bind(T0 - 10 * DAY)
      .run();
    await env.DB.prepare("UPDATE variants SET dirty_since = NULL").run();

    const counting = countingDb(env.DB);
    api.deps.clock.advance(HOUR);
    await recomputeTrust({ ...api.deps, env: { ...env, DB: counting.db } });

    expect(counting.count()).toBeLessThanOrEqual(TRUST_JOB_MAX_QUERIES);
    const trust = await rows<{ id: string; discrepancies: number }>(
      "SELECT id, discrepancies FROM installations ORDER BY id",
    );
    expect(trust).toEqual(
      installations
        .map((id) => ({ id, discrepancies: id === confirmed ? 0 : 1 }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    );
    expect(
      await rows(
        "SELECT COUNT(*) AS n FROM installations WHERE trust_updated_at = ?",
        api.deps.clock.now(),
      ),
    ).toEqual([{ n: 12 }]);
  });

  it("una observación confirmada a más de 1 h no cuenta como discrepancia", async () => {
    const api = testApp();
    const [a, b] = [uuid(), uuid()];
    await submitAt(api, a, "203.0.113.1");
    api.deps.clock.advance(2 * HOUR);
    await submitAt(api, b, "203.0.114.1");
    await env.DB.prepare(
      "UPDATE observations SET status = 'corroborated', price_minor = price_minor / 2 WHERE installation_id = ?",
    )
      .bind(a)
      .run();
    await recomputeTrust(api.deps);
    expect(await rows("SELECT discrepancies FROM installations WHERE id = ?", b)).toEqual([
      { discrepancies: 0 },
    ]);
  });
});

describe("trabajos programados", () => {
  it("el fallo de un trabajo no impide los siguientes y se relanza al final", async () => {
    const ran: string[] = [];
    const failing = async () => {
      ran.push("trust");
      throw new Error("límite de consultas");
    };
    const purge = async () => {
      ran.push("purge");
    };
    await expect(runJobs([failing, purge], testDeps())).rejects.toThrow("límite de consultas");
    expect(ran).toEqual(["trust", "purge"]);
  });
});

describe("purga de datos de red", () => {
  it("borra sales y grupos de más de 48 h", async () => {
    const api = testApp();
    await submitAt(api, uuid(), "203.0.113.1");
    const deps = testDeps(new FakeClock(T0 + 49 * HOUR));
    const { NetOrigin } = await import("../../src/adapters/net-origin.ts");
    await new NetOrigin(env.DB).purge(deps.clock.now());
    expect(await rows("SELECT * FROM net_salts")).toEqual([]);
    expect(await rows("SELECT * FROM net_groups")).toEqual([]);
  });
});

describe("retención", () => {
  it("anonimiza observaciones > 180 días y borra las de > 400 días", async () => {
    const api = testApp();
    for (const [n, age] of [
      [1, 10],
      [2, 181],
      [3, 401],
    ] as const) {
      api.deps.clock = new FakeClock(T0 - age * DAY);
      await submitAt(api, uuid(), `203.0.113.${n}`);
    }
    await applyRetention(testDeps(new FakeClock(T0)));
    const remaining = await rows(
      "SELECT installation_id IS NULL AS anon, net_group IS NULL AS no_group, observed_at FROM observations ORDER BY observed_at",
    );
    expect(remaining).toEqual([
      { anon: 1, no_group: 1, observed_at: T0 - 181 * DAY },
      { anon: 0, no_group: 0, observed_at: T0 - 10 * DAY },
    ]);
  });
});
