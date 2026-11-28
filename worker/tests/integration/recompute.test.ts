import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { recomputeDirtyVariants } from "../../src/services/recompute.ts";
import {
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
