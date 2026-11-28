import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { applyRetention } from "../../src/services/retention.ts";
import { recomputeTrust } from "../../src/services/trust-job.ts";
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
