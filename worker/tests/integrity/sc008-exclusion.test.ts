import { describe, expect, it } from "vitest";
import { ADMIN, eligibleInstallation, testApp } from "../support.ts";
import { history, submitPrice } from "./helpers.ts";

describe("SC-008: excluir una instalación y recalcular", () => {
  it("tras el siguiente recálculo ninguna observación suya cuenta en price_points", async () => {
    const api = testApp();
    const bad = await eligibleInstallation();
    await submitPrice(api, bad, "203.0.113.1", 709900);
    for (const n of [2, 3])
      await submitPrice(api, await eligibleInstallation(), `203.0.113.${n}`, 709900);
    const before = await history(api);
    expect(before.points).toEqual([
      expect.objectContaining({ support: "corroborated", independentInstallations: 3 }),
    ]);

    expect(
      (await api.post(`/admin/installations/${bad}/exclude`, { reason: "abuso" }, ADMIN)).status,
    ).toBe(200);
    api.deps.clock.advance(1000);
    const after = await history(api);
    expect(after.points).toEqual([
      expect.objectContaining({ support: "unconfirmed", independentInstallations: 2 }),
    ]);
  });
});
