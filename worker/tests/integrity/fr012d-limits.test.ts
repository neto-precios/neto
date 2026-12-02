import { describe, expect, it } from "vitest";
import { NetOrigin } from "../../src/adapters/net-origin.ts";
import { runScheduled } from "../../src/scheduled.ts";
import { DAY, FakeClock, HOUR, rows, testApp, testDeps, uuid } from "../support.ts";
import { env } from "cloudflare:test";
import { submitPrice } from "./helpers.ts";

describe("FR-012d: límites y retención de datos de red", () => {
  it("la observación 61 de una instalación en una hora es 429", async () => {
    const api = testApp();
    const installation = uuid();
    for (let i = 0; i < 60; i++)
      expect((await submitPrice(api, installation, "203.0.113.1", 100000 + i)).status).toBe(202);
    expect((await submitPrice(api, installation, "203.0.113.1", 99)).status).toBe(429);
    api.deps.clock.advance(HOUR + 1);
    expect((await submitPrice(api, installation, "203.0.113.1", 98)).status).toBe(202);
  });

  it("tras 48 h el trabajo horario no deja sales ni grupos de ese día", async () => {
    const api = testApp();
    await submitPrice(api, uuid(), "203.0.113.1", 100000);
    expect(await rows("SELECT day FROM net_salts")).toHaveLength(1);
    const later = testDeps(new FakeClock(api.deps.clock.now() + 2 * DAY + HOUR));
    await runScheduled("0 * * * *", later);
    expect(await rows("SELECT * FROM net_salts")).toEqual([]);
    expect(await rows("SELECT * FROM net_groups")).toEqual([]);
    expect(NetOrigin).toBeDefined();
    expect(env.DB).toBeDefined();
  });
});
