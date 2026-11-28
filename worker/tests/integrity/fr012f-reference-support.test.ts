import { computeVerdict } from "@neto/shared";
import { describe, expect, it } from "vitest";
import { DAY, eligibleInstallation, HOUR, testApp } from "../support.ts";
import { history, submitPrice } from "./helpers.ts";

const REFERENCE = 999900;
const CURRENT = 709900;

/** Historial suficiente (FR-015): precio actual corroborado en 4 días a lo largo de 9 días. */
async function baseline(api: ReturnType<typeof testApp>) {
  const regulars = [
    await eligibleInstallation(),
    await eligibleInstallation(),
    await eligibleInstallation(),
  ];
  for (let day = 0; day < 4; day++) {
    for (const [n, installation] of regulars.entries())
      await submitPrice(api, installation, `203.0.113.${n + 1}`, CURRENT);
    api.deps.clock.advance(3 * DAY);
  }
}

const verdictOf = async (api: ReturnType<typeof testApp>) => {
  const h = await history(api);
  return computeVerdict({
    advertisedPrevious: { minor: REFERENCE, currency: "MXN" },
    points: h.points,
    levels90d: h.levels90d,
    now: api.deps.clock.now(),
  });
};

describe("FR-012f: respaldo del precio de referencia", () => {
  it("5 instalaciones en un solo día no bastan para «descuento real»; en 2 días sí", async () => {
    const api = testApp();
    await baseline(api);
    const witnesses = await Promise.all(Array.from({ length: 5 }, () => eligibleInstallation()));
    for (const [n, w] of witnesses.entries())
      await submitPrice(api, w, `198.51.100.${n + 1}`, REFERENCE);
    expect((await verdictOf(api)).kind).not.toBe("real");

    api.deps.clock.advance(DAY);
    for (const [n, w] of witnesses.entries())
      await submitPrice(api, w, `198.51.100.${n + 1}`, REFERENCE);
    expect(await verdictOf(api)).toEqual({ kind: "real" });
  });

  it("SC-006: un precio de referencia inyectado por una campaña nunca produce «real»", async () => {
    const api = testApp();
    await baseline(api);
    for (let day = 0; day < 3; day++) {
      for (let i = 0; i < 20; i++)
        await submitPrice(api, await eligibleInstallation(), "192.0.2.66", REFERENCE);
      api.deps.clock.advance(DAY + HOUR);
    }
    expect((await verdictOf(api)).kind).not.toBe("real");
  });
});
