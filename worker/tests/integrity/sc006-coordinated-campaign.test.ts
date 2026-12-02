import { describe, expect, it } from "vitest";
import { eligibleInstallation, HOUR } from "../support.ts";
import { testApp } from "../support.ts";
import { history, statsOf, submitPrice } from "./helpers.ts";

describe("SC-006: campaña coordinada desde una sola red", () => {
  it("20 instalaciones habilitadas en la misma red no cambian mín./máx./habitual", async () => {
    const api = testApp();
    // Historial legítimo: 3 redes distintas.
    for (const n of [1, 2, 3])
      await submitPrice(api, await eligibleInstallation(), `203.0.113.${n}`, 709900);
    const before = statsOf(await history(api), api.deps.clock.now());
    expect(before.max?.minor).toBe(709900);

    api.deps.clock.advance(HOUR);
    for (let i = 0; i < 20; i++) {
      expect(
        (await submitPrice(api, await eligibleInstallation(), "198.51.100.66", 1299900)).status,
      ).toBe(202);
    }
    const after = await history(api);
    expect(statsOf(after, api.deps.clock.now())).toEqual(before);
    expect(after.points.filter((p) => p.price.minor === 1299900).map((p) => p.support)).toEqual([
      "unconfirmed",
    ]);
  });
});
