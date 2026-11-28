import { describe, expect, it } from "vitest";
import { chartGeometry, renderChart } from "../../../src/content/panel/chart-svg.ts";
import { hp } from "../../support/history.ts";

const SIZE = { width: 300, height: 100, padding: 10 };

describe("chartGeometry", () => {
  it("serie vacía → sin geometría", () => {
    expect(chartGeometry([], SIZE)).toBeNull();
  });

  it("escala el tiempo de izquierda a derecha y el precio de abajo arriba", () => {
    const geometry = chartGeometry([hp(10, 1000), hp(5, 2000), hp(0, 1500)], SIZE);
    const [first, second, last] = geometry?.markers ?? [];
    expect(first).toMatchObject({ x: 10, y: 90 }); // primer día, precio mínimo
    expect(second).toMatchObject({ x: 150, y: 10 }); // mitad del tiempo, precio máximo
    expect(last).toMatchObject({ x: 290, y: 50 });
  });

  it("dibuja una línea escalonada: horizontal hasta el siguiente punto y luego vertical", () => {
    const geometry = chartGeometry([hp(10, 1000), hp(0, 2000)], SIZE);
    expect(geometry?.path).toBe("M10 90 H290 V10");
  });

  it("un solo punto se dibuja centrado verticalmente", () => {
    const geometry = chartGeometry([hp(0, 1000)], SIZE);
    expect(geometry?.markers[0]).toMatchObject({ y: 50 });
  });

  it("la línea solo une puntos confirmados; los sin confirmar quedan como marcas sueltas", () => {
    const geometry = chartGeometry([hp(10, 1000), hp(5, 9000, "unconfirmed"), hp(0, 2000)], SIZE);
    expect(geometry?.path).toBe("M10 90 H290 V80");
    expect(geometry?.markers.map((m) => m.support)).toEqual([
      "corroborated",
      "unconfirmed",
      "corroborated",
    ]);
  });
});

describe("renderChart", () => {
  it("serie vacía → sin SVG", () => {
    expect(renderChart(document, [], SIZE)).toBeNull();
  });

  it("marca de forma distinta puntos sin confirmar, corroborados y verificados (FR-012i)", () => {
    const svg = renderChart(
      document,
      [hp(2, 1000, "unconfirmed"), hp(1, 1100), hp(0, 1200, "verified")],
      SIZE,
    );
    expect(svg?.tagName.toLowerCase()).toBe("svg");
    const classes = [...(svg?.querySelectorAll("circle") ?? [])].map((c) =>
      c.getAttribute("class"),
    );
    expect(classes).toEqual([
      "neto-point neto-point--unconfirmed",
      "neto-point neto-point--corroborated",
      "neto-point neto-point--verified",
    ]);
    expect(svg?.getAttribute("role")).toBe("img");
  });
});
