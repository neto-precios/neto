import { describe, expect, it } from "vitest";
import { eligibleInstallation, HOUR, rows, testApp } from "../support.ts";
import { history, submitPrice } from "./helpers.ts";

describe("FR-012e: cambio > 50 % exige más instalaciones", () => {
  it("3 instalaciones → unconfirmed; 6 → corroborated", async () => {
    const api = testApp();
    for (const n of [1, 2, 3])
      await submitPrice(api, await eligibleInstallation(), `203.0.113.${n}`, 1000000);
    await history(api);
    api.deps.clock.advance(HOUR);

    for (const n of [11, 12, 13])
      await submitPrice(api, await eligibleInstallation(), `203.0.113.${n}`, 400000);
    await history(api);
    expect(
      await rows("SELECT DISTINCT status FROM observations WHERE price_minor = 400000"),
    ).toEqual([{ status: "unconfirmed" }]);

    for (const n of [14, 15, 16])
      await submitPrice(api, await eligibleInstallation(), `203.0.113.${n}`, 400000);
    await history(api);
    expect(
      await rows("SELECT DISTINCT status FROM observations WHERE price_minor = 400000"),
    ).toEqual([{ status: "corroborated" }]);
  });
});
