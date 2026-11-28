import type { PriceLevel } from "@neto/shared";
import { describe, expect, it } from "vitest";
import { createPanelView } from "../../../src/content/panel/render.ts";
import { STRINGS } from "../../../src/content/panel/strings.ts";
import { DAY, history, hp, NOW } from "../../support/history.ts";

const mxn = (minor: number) => ({ minor, currency: "MXN" });
const points = [80, 70, 60, 50, 40, 30, 20, 10, 1].map((d) => hp(d, 729900));

function show(opts: {
  levels?: PriceLevel[];
  price?: number;
  previous?: number | null;
  pts?: typeof points;
}) {
  const root = document.createElement("div");
  const view = createPanelView(root, { now: () => NOW, onAction: () => {} });
  view.show({
    kind: "history",
    history: { ...history(opts.pts ?? points), levels90d: opts.levels ?? [] },
    contributionEnabled: true,
    page: {
      price: mxn(opts.price ?? 729900),
      advertisedPrevious: opts.previous === null ? null : mxn(opts.previous ?? 999900),
    },
  });
  return {
    verdict: root.querySelector("[data-verdict]")?.textContent ?? null,
    kind: root.querySelector("[data-verdict]")?.getAttribute("data-verdict") ?? null,
    lowest: root.querySelector("[data-lowest-90d]")?.textContent ?? null,
  };
}

const strong: PriceLevel = {
  price: mxn(999900),
  support: "corroborated",
  independentInstallations: 6,
  distinctDays: 3,
  lastSeenAt: NOW - DAY,
};

describe("veredicto en el panel", () => {
  it("descuento real", () => {
    expect(show({ levels: [strong] })).toMatchObject({
      kind: "real",
      verdict: STRINGS.verdict.real,
    });
  });

  it("referencia no observada con el precio habitual formateado", () => {
    expect(show({ levels: [] })).toMatchObject({
      kind: "reference_not_observed",
      verdict: "El precio de referencia no aparece en el historial. Precio habitual: $7,299",
    });
  });

  it("datos insuficientes", () => {
    expect(show({ pts: [hp(2, 729900), hp(1, 729900)] })).toMatchObject({
      kind: "insufficient_data",
      verdict: STRINGS.verdict.insufficient_data,
    });
  });

  it("sin precio anterior anunciado no se muestra veredicto", () => {
    expect(show({ previous: null }).verdict).toBeNull();
  });

  it("indica «precio más bajo en 90 días» cuando corresponde", () => {
    expect(show({ price: 699900, previous: null }).lowest).toBe(STRINGS.lowest90d);
    expect(show({ price: 739900, previous: null }).lowest).toBeNull();
  });
});
