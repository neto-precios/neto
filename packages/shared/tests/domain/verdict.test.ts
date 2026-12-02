import { describe, expect, it } from "vitest";
import type { PriceLevel } from "../../src/contracts/api.ts";
import { computeVerdict, isLowestIn90Days } from "../../src/domain/verdict.ts";
import { DAY } from "../support/fakes.ts";
import { point, T0 } from "../support/points.ts";

const NOW = T0 + 100 * DAY;
const mxn = (minor: number) => ({ minor, currency: "MXN" });
// 10 días corroborados entre el día 80 y el 98 (rango ≥ 7 días).
const enoughPoints = [80, 82, 84, 86, 88, 90, 92, 94, 96, 98].map((d) => point(d, 70000));

const level = (minor: number, overrides: Partial<PriceLevel> = {}): PriceLevel => ({
  price: mxn(minor),
  support: "corroborated",
  independentInstallations: 5,
  distinctDays: 2,
  lastSeenAt: NOW - DAY,
  ...overrides,
});

const verdict = (levels: PriceLevel[], points = enoughPoints, previous = 99990) =>
  computeVerdict({ advertisedPrevious: mxn(previous), points, levels90d: levels, now: NOW });

describe("computeVerdict", () => {
  it("datos insuficientes con < 3 puntos confirmados en 90 días (FR-015)", () => {
    expect(verdict([level(99990)], [point(97, 70000), point(98, 70000)])).toEqual({
      kind: "insufficient_data",
    });
  });

  it("datos insuficientes si entre el primero y el último hay < 7 días", () => {
    const points = [
      point(92, 70000),
      point(95, 70000),
      point(98, 70000, "corroborated", { hour: 11 }),
    ];
    expect(verdict([level(99990)], points)).toEqual({ kind: "insufficient_data" });
  });

  it("los puntos sin confirmar o de hace más de 90 días no cuentan para el mínimo de datos", () => {
    const points = [
      point(1, 70000),
      point(5, 70000),
      point(95, 70000, "unconfirmed"),
      point(97, 70000),
      point(98, 70000),
    ];
    expect(verdict([level(99990)], points)).toEqual({ kind: "insufficient_data" });
  });

  it("real si un nivel a ±1 % del precio anterior está verificado", () => {
    expect(
      verdict([
        level(100500, { support: "verified", independentInstallations: 1, distinctDays: 1 }),
      ]),
    ).toEqual({
      kind: "real",
    });
  });

  it("real con respaldo fuerte: ≥ 5 instalaciones en ≥ 2 días (FR-012f)", () => {
    expect(verdict([level(99990)])).toEqual({ kind: "real" });
  });

  it.each([
    ["4 instalaciones", { independentInstallations: 4 }],
    ["un solo día", { distinctDays: 1 }],
    ["sin confirmar", { support: "unconfirmed" as const }],
  ])("con respaldo débil (%s) no se afirma nada: datos insuficientes", (_, change) => {
    expect(verdict([level(99990, change)])).toEqual({ kind: "insufficient_data" });
  });

  it("referencia no observada si ningún nivel coincide, con el precio habitual", () => {
    expect(verdict([level(70000)])).toEqual({
      kind: "reference_not_observed",
      usualPrice: mxn(70000),
    });
  });

  it("un nivel fuera de ±1 % no cuenta como coincidencia", () => {
    expect(verdict([level(101100)])).toMatchObject({ kind: "reference_not_observed" });
  });
});

describe("isLowestIn90Days", () => {
  it("el precio actual ≤ mínimo confirmado de 90 días con datos suficientes", () => {
    expect(isLowestIn90Days(mxn(69000), enoughPoints, NOW)).toBe(true);
    expect(isLowestIn90Days(mxn(70000), enoughPoints, NOW)).toBe(true);
    expect(isLowestIn90Days(mxn(70001), enoughPoints, NOW)).toBe(false);
  });

  it("sin datos suficientes no se afirma", () => {
    expect(isLowestIn90Days(mxn(1), [point(98, 70000)], NOW)).toBe(false);
  });

  it("ignora precios fuera de los 90 días y otras monedas", () => {
    const points = [...enoughPoints, point(1, 100)];
    expect(isLowestIn90Days(mxn(69000), points, NOW)).toBe(true);
    expect(isLowestIn90Days({ minor: 1, currency: "USD" }, enoughPoints, NOW)).toBe(false);
  });
});
