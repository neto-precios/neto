import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { EvaluationStore } from "../../src/adapters/d1-evaluation.ts";
import { recomputeDirtyVariants } from "../../src/services/recompute.ts";
import {
  ADMIN,
  DAY,
  eligibleInstallation,
  FakeClock,
  HOUR,
  observationBody,
  rows,
  T0,
  testApp,
  testDeps,
  VARIANT_A,
} from "../support.ts";

async function submit(
  api: ReturnType<typeof testApp>,
  installation: string,
  ip: string,
  minor = 709900,
) {
  const body = observationBody(installation, api.deps.clock.now(), {
    price: { minor, currency: "MXN" },
    context: { ...observationBody(installation, 0).context, advertisedPrevious: null },
  });
  const response = await api.post("/v1/observations", body, { "CF-Connecting-IP": ip });
  expect(response.status).toBe(202);
}

describe("recálculo de variantes sucias", () => {
  it("corrobora con 3 instalaciones habilitadas de redes distintas y regenera price_points", async () => {
    const api = testApp();
    for (const n of [1, 2, 3]) await submit(api, await eligibleInstallation(), `203.0.113.${n}`);
    api.deps.clock.advance(60_000);
    await recomputeDirtyVariants(api.deps);

    expect(await rows("SELECT status, independent_count FROM observations")).toEqual(
      Array(3).fill({ status: "corroborated", independent_count: 3 }),
    );
    expect(
      await rows("SELECT day, price_minor, support, independent_installations FROM price_points"),
    ).toEqual([
      {
        day: "2026-11-01",
        price_minor: 709900,
        support: "corroborated",
        independent_installations: 3,
      },
    ]);
    expect(
      await rows(
        "SELECT version, dirty_since, last_corroborated_price_minor, last_corroborated_at FROM variants",
      ),
    ).toEqual([
      {
        version: 1,
        dirty_since: null,
        last_corroborated_price_minor: 709900,
        last_corroborated_at: T0,
      },
    ]);
    expect(await rows("SELECT canonical_title FROM products")).toEqual([
      { canonical_title: "Samsung Galaxy A56 5g Dual Sim 256 Gb Awesome Graphite 8 Gb Ram" },
    ]);
  });

  it("sin variantes sucias no hace nada", async () => {
    await recomputeDirtyVariants(testDeps());
    expect(await rows("SELECT * FROM price_points")).toEqual([]);
  });

  it("recalcula desde dirty_since − 12 h: observaciones nuevas corroboran a las anteriores", async () => {
    const api = testApp();
    await submit(api, await eligibleInstallation(), "203.0.113.1");
    await recomputeDirtyVariants(api.deps);
    expect(await rows("SELECT status FROM observations")).toEqual([{ status: "unconfirmed" }]);
    api.deps.clock.advance(10 * HOUR);
    await submit(api, await eligibleInstallation(), "203.0.113.2");
    await submit(api, await eligibleInstallation(), "203.0.113.3");
    await recomputeDirtyVariants(api.deps);
    expect(
      (await rows("SELECT status FROM observations ORDER BY observed_at")).map((r) => r.status),
    ).toEqual(["corroborated", "corroborated", "corroborated"]);
    expect(await rows("SELECT version FROM variants")).toEqual([{ version: 2 }]);
  });

  it("no recalcula observaciones de más de 180 días", async () => {
    const deps = testDeps(new FakeClock(T0));
    const api = testApp(deps);
    await submit(api, await eligibleInstallation(), "203.0.113.1");
    await env.DB.prepare("UPDATE observations SET status = 'verified'").run();
    deps.clock = new FakeClock(T0 + 181 * DAY);
    await env.DB.prepare("UPDATE variants SET dirty_since = ?").bind(T0).run();
    await recomputeDirtyVariants(deps);
    expect(await rows("SELECT status FROM observations")).toEqual([{ status: "verified" }]);
  });

  it("descarta una observación con título contradictorio una vez hay título canónico", async () => {
    const api = testApp();
    for (const n of [1, 2, 3]) await submit(api, await eligibleInstallation(), `203.0.113.${n}`);
    await recomputeDirtyVariants(api.deps);
    api.deps.clock.advance(HOUR);
    const liar = await eligibleInstallation();
    const body = observationBody(liar, api.deps.clock.now(), {
      price: { minor: 100, currency: "MXN" },
      context: {
        ...observationBody(liar, 0).context,
        title: "Licuadora Oster 600 W",
        advertisedPrevious: null,
      },
    });
    await api.post("/v1/observations", body, { "CF-Connecting-IP": "198.51.100.1" });
    await recomputeDirtyVariants(api.deps);
    expect(
      await rows("SELECT status, status_reason FROM observations WHERE price_minor = 100"),
    ).toEqual([{ status: "discarded", status_reason: "context_mismatch" }]);
  });

  it("usa el título más frecuente entre observaciones confirmadas del producto", async () => {
    const api = testApp();
    for (const n of [1, 2, 3]) await submit(api, await eligibleInstallation(), `203.0.113.${n}`);
    await recomputeDirtyVariants(api.deps);
    expect((await rows<{ id: string }>("SELECT id FROM variants"))[0]?.id).toBe(VARIANT_A);
  });
});

describe("regresiones del recálculo", () => {
  it("una observación que llega mientras se recalcula deja la variante sucia", async () => {
    const api = testApp();
    await submit(api, await eligibleInstallation(), "203.0.113.1");
    const store = new EvaluationStore(env.DB);
    const [variant] = await store.listDirtyVariants(10);
    if (!variant) throw new Error("variante no sucia");
    // Llega otra observación (posterior: `dirty_since` no cambia) antes de guardar el recálculo.
    api.deps.clock.advance(HOUR);
    await submit(api, await eligibleInstallation(), "203.0.113.2");
    await store.saveRecompute({
      variantId: variant.id,
      dirtyGenerationRead: variant.dirtyGeneration,
      windowStart: variant.dirtySince,
      evaluations: [],
      fromDay: "2026-11-01",
      points: [],
      lastConfirmed: null,
      now: api.deps.clock.now(),
    });
    expect(await rows("SELECT dirty_since FROM variants")).toEqual([{ dirty_since: T0 }]);
    await recomputeDirtyVariants(api.deps);
    expect(await rows("SELECT dirty_since FROM variants")).toEqual([{ dirty_since: null }]);
    expect(await rows("SELECT COUNT(*) AS n FROM observations WHERE evaluated_at IS NULL")).toEqual(
      [{ n: 0 }],
    );
  });

  it("tras excluir una instalación, el último corroborado deja de mostrarse si ya no hay confirmados", async () => {
    const api = testApp();
    const bad = await eligibleInstallation();
    await submit(api, bad, "203.0.113.1");
    for (const n of [2, 3]) await submit(api, await eligibleInstallation(), `203.0.113.${n}`);
    await recomputeDirtyVariants(api.deps);
    expect(await rows("SELECT last_corroborated_price_minor FROM variants")).toEqual([
      { last_corroborated_price_minor: 709900 },
    ]);

    const excluded = await api.post(
      `/admin/installations/${bad}/exclude`,
      { reason: "abuso" },
      ADMIN,
    );
    expect(excluded.status).toBe(200);
    api.deps.clock.advance(1000);
    await recomputeDirtyVariants(api.deps);
    expect(
      await rows("SELECT last_corroborated_price_minor, last_corroborated_at FROM variants"),
    ).toEqual([{ last_corroborated_price_minor: null, last_corroborated_at: null }]);
    const query = "siteId=MLM&kind=catalog&mlId=MLM47104346&variantKey=MLM51032045";
    const body = (await (await api.get(`/v1/history?${query}`)).json()) as Record<string, unknown>;
    expect(body.lastCorroborated).toBeNull();
  });

  it("si cambia el contexto del producto, las demás variantes se recalculan", async () => {
    const api = testApp();
    const other = await eligibleInstallation();
    const body = observationBody(other, api.deps.clock.now(), {
      variant: { key: "MLM99999999", attributes: null },
      price: { minor: 100, currency: "MXN" },
      context: {
        ...observationBody(other, 0).context,
        title: "Licuadora Oster 600 W",
        advertisedPrevious: null,
      },
    });
    await api.post("/v1/observations", body, { "CF-Connecting-IP": "198.51.100.1" });
    await recomputeDirtyVariants(api.deps);
    expect(await rows("SELECT status FROM observations")).toEqual([{ status: "unconfirmed" }]);

    api.deps.clock.advance(HOUR);
    for (const n of [1, 2, 3]) await submit(api, await eligibleInstallation(), `203.0.113.${n}`);
    await recomputeDirtyVariants(api.deps); // fija el título canónico y ensucia la otra variante
    await recomputeDirtyVariants(api.deps);
    expect(
      await rows("SELECT status, status_reason FROM observations WHERE price_minor = 100"),
    ).toEqual([{ status: "discarded", status_reason: "context_mismatch" }]);
  });
});
