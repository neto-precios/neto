import { describe, expect, it } from "vitest";
import { computeStats } from "../../src/domain/history-stats.ts";
import { DAY } from "../support/fakes.ts";
import { point, T0 } from "../support/points.ts";

const mxn = (minor: number) => ({ minor, currency: "MXN" });
const NOW = T0 + 100 * DAY;

describe("computeStats", () => {
  it("sin puntos devuelve estadísticos ausentes", () => {
    expect(computeStats([], "all", NOW)).toEqual({});
  });

  it("calcula actual, mínimo, máximo, habitual y primera observación de todo el historial", () => {
    const points = [point(0, 1000), point(10, 1200), point(20, 900), point(99, 1100)];
    expect(computeStats(points, "all", NOW)).toEqual({
      current: { price: mxn(1100), at: points[3]?.lastSeenAt },
      min: mxn(900),
      max: mxn(1200),
      usual: mxn(1000),
      firstObservedAt: points[0]?.firstSeenAt,
    });
  });

  it("el rango limita mín./máx./habitual pero no la primera observación ni el actual", () => {
    const points = [point(0, 500), point(50, 2000), point(80, 1000), point(95, 1100)];
    const stats = computeStats(points, "30d", NOW);
    expect(stats.min).toEqual(mxn(1000));
    expect(stats.max).toEqual(mxn(1100));
    expect(stats.firstObservedAt).toBe(points[0]?.firstSeenAt);
    expect(computeStats(points, "90d", NOW).max).toEqual(mxn(2000));
    expect(computeStats(points, "90d", NOW).min).toEqual(mxn(1000));
  });

  it("ignora los puntos sin confirmar", () => {
    const points = [point(90, 1000), point(91, 1, "unconfirmed"), point(92, 999999, "unconfirmed")];
    const stats = computeStats(points, "all", NOW);
    expect(stats.min).toEqual(mxn(1000));
    expect(stats.max).toEqual(mxn(1000));
    expect(stats.current?.price).toEqual(mxn(1000));
  });

  it("cuenta los verificados como confirmados", () => {
    expect(computeStats([point(90, 700, "verified")], "all", NOW).min).toEqual(mxn(700));
  });

  it("con solo puntos sin confirmar no hay estadísticos", () => {
    expect(computeStats([point(90, 1000, "unconfirmed")], "all", NOW)).toEqual({});
  });

  it("el habitual es la mediana de un precio por día: el último del día", () => {
    const points = [
      point(90, 1000, "corroborated", { hour: 8 }),
      point(90, 5000, "corroborated", { hour: 20 }), // último del día 90
      point(91, 2000),
      point(92, 3000),
    ];
    // Días: 5000, 2000, 3000 → mediana 3000 (no 2500 de mezclar los 4 puntos).
    expect(computeStats(points, "all", NOW).usual).toEqual(mxn(3000));
  });

  it("con un número par de días el habitual es el menor de los dos centrales (un precio observado)", () => {
    const points = [point(90, 1000), point(91, 2000), point(92, 3000), point(93, 4000)];
    expect(computeStats(points, "all", NOW).usual).toEqual(mxn(2000));
  });

  it("nunca mezcla monedas: usa la del punto más reciente", () => {
    const points = [
      point(90, 1, "corroborated", { currency: "USD" }),
      point(91, 1000),
      point(92, 1200),
    ];
    const stats = computeStats(points, "all", NOW);
    expect(stats.min).toEqual(mxn(1000));
    expect(stats.firstObservedAt).toBe(points[1]?.firstSeenAt);
  });
});
