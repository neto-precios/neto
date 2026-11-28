import { describe, expect, it } from "vitest";
import { buildLevels90d } from "../../src/domain/price-points.ts";
import { DAY } from "../support/fakes.ts";
import { point, T0 } from "../support/points.ts";

const NOW = T0 + 100 * DAY;

describe("buildLevels90d", () => {
  it("sin puntos no hay niveles", () => {
    expect(buildLevels90d([], NOW)).toEqual([]);
  });

  it("agrupa precios a ±1 % en un nivel con días distintos y máximo de instalaciones", () => {
    const points = [
      point(80, 10000, "corroborated", { installations: 3 }),
      point(81, 10050, "corroborated", { installations: 5 }),
      point(81, 10080, "corroborated", { installations: 4, hour: 18 }),
      point(85, 20000, "corroborated", { installations: 3 }),
    ];
    const levels = buildLevels90d(points, NOW);
    expect(levels).toHaveLength(2);
    expect(levels[0]).toEqual({
      price: { minor: 10050, currency: "MXN" },
      support: "corroborated",
      independentInstallations: 5,
      distinctDays: 2,
      lastSeenAt: points[2]?.lastSeenAt,
    });
    expect(levels[1]).toMatchObject({ price: { minor: 20000 }, distinctDays: 1 });
  });

  it("toma el mejor respaldo y cuenta solo los días con ese respaldo", () => {
    const points = [
      point(80, 10000, "unconfirmed", { installations: 1 }),
      point(81, 10000, "unconfirmed", { installations: 1 }),
      point(82, 10000, "corroborated", { installations: 5 }),
    ];
    // Un día corroborado no se convierte en "≥ 2 días" por puntos sin confirmar (FR-012f).
    expect(buildLevels90d(points, NOW)).toEqual([
      expect.objectContaining({
        support: "corroborated",
        independentInstallations: 5,
        distinctDays: 1,
      }),
    ]);
  });

  it("un nivel verificado prevalece sobre corroborado", () => {
    const points = [
      point(80, 10000, "corroborated"),
      point(81, 10000, "verified", { installations: 1 }),
    ];
    expect(buildLevels90d(points, NOW)[0]).toMatchObject({ support: "verified", distinctDays: 1 });
  });

  it("excluye lo anterior a 90 días", () => {
    expect(buildLevels90d([point(5, 10000), point(9, 10000)], NOW)).toEqual([]);
    expect(buildLevels90d([point(9, 10000), point(11, 10000)], NOW)).toHaveLength(1);
  });

  it("separa monedas distintas", () => {
    const points = [point(80, 10000), point(81, 10000, "corroborated", { currency: "USD" })];
    expect(buildLevels90d(points, NOW)).toHaveLength(2);
  });
});
