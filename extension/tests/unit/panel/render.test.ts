import { describe, expect, it, vi } from "vitest";
import { createPanelView } from "../../../src/content/panel/render.ts";
import { STRINGS } from "../../../src/content/panel/strings.ts";
import { history, hp, NOW } from "../../support/history.ts";

function setup() {
  const root = document.createElement("div");
  const onAction = vi.fn();
  const view = createPanelView(root, { now: () => NOW, onAction });
  const text = () => root.textContent?.replace(/\s+/g, " ") ?? "";
  const stat = (name: string) => root.querySelector(`[data-stat="${name}"]`)?.textContent ?? null;
  return { root, view, text, stat, onAction };
}

describe("panel", () => {
  it("loading muestra un indicador", () => {
    const { view, text, root } = setup();
    view.show({ kind: "loading" });
    expect(text()).toContain(STRINGS.loading);
    expect(root.querySelector("[aria-busy='true']")).not.toBeNull();
  });

  it("empty explica que la visita empieza a construir el historial", () => {
    const { view, text } = setup();
    view.show({ kind: "history", history: history([]), contributionEnabled: true });
    expect(text()).toContain(STRINGS.empty);
  });

  it("empty con la contribución desactivada invita a activarla", () => {
    const { view, text } = setup();
    view.show({ kind: "history", history: history([]), contributionEnabled: false });
    expect(text()).toContain(STRINGS.emptyContributionDisabled);
  });

  it("unconfirmed_only muestra puntos pero no mín./máx.", () => {
    const { view, text, stat, root } = setup();
    view.show({
      kind: "history",
      history: history([hp(1, 1000, "unconfirmed")]),
      contributionEnabled: true,
    });
    expect(text()).toContain(STRINGS.unconfirmedOnly);
    expect(stat("min")).toBeNull();
    expect(root.querySelector("svg")).not.toBeNull();
  });

  it("unavailable y uncertain muestran sus textos", () => {
    const { view, text } = setup();
    view.show({ kind: "unavailable" });
    expect(text()).toContain(STRINGS.unavailable);
    view.show({ kind: "uncertain" });
    expect(text()).toContain(STRINGS.uncertain);
  });

  it("history muestra gráfica, actual, mín., máx., habitual, primera observación y respaldo", () => {
    const { view, stat, root, text } = setup();
    const points = [
      hp(80, 749900),
      hp(40, 729900),
      hp(20, 729900),
      hp(1, 709900, "corroborated", 5),
    ];
    view.show({ kind: "history", history: history(points), contributionEnabled: true });
    expect(root.querySelector("svg")).not.toBeNull();
    expect(stat("current")).toBe("$7,099");
    expect(stat("min")).toBe("$7,099");
    expect(stat("max")).toBe("$7,499");
    expect(stat("usual")).toBe("$7,299");
    expect(stat("first")).toBe("9 sep 2026");
    expect(text()).toContain("Confirmado por 5 personas");
  });

  it("el selector de rango recalcula mín./máx. sin pedir datos otra vez (FR-003)", () => {
    const { view, stat, root, onAction } = setup();
    const points = [hp(80, 749900), hp(20, 729900), hp(1, 709900)];
    view.show({ kind: "history", history: history(points), contributionEnabled: true });
    expect(stat("max")).toBe("$7,499");
    root.querySelector<HTMLButtonElement>('[data-range="30d"]')?.click();
    expect(stat("max")).toBe("$7,299");
    expect(root.querySelector('[data-range="30d"]')?.getAttribute("aria-pressed")).toBe("true");
    root.querySelector<HTMLButtonElement>('[data-range="all"]')?.click();
    expect(stat("max")).toBe("$7,499");
    expect(onAction).not.toHaveBeenCalled();
  });

  it("muestra «Verificado» si el último precio está verificado", () => {
    const { view, text } = setup();
    view.show({
      kind: "history",
      history: history([hp(1, 1000, "verified", 1)]),
      contributionEnabled: true,
    });
    expect(text()).toContain(STRINGS.verified);
  });

  it("formatea centavos cuando los hay", () => {
    const { view, stat } = setup();
    view.show({ kind: "history", history: history([hp(1, 275972)]), contributionEnabled: true });
    expect(stat("current")).toBe("$2,759.72");
  });

  it("notice explica qué se aporta, permite desactivar y aceptar (FR-010)", () => {
    const { view, text, root, onAction } = setup();
    view.show({ kind: "notice", contributionEnabled: true });
    expect(text()).toContain(STRINGS.noticeBody);
    const toggle = root.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(toggle?.checked).toBe(true);
    toggle?.click();
    expect(onAction).toHaveBeenCalledWith({ type: "contribution.set", enabled: false });
    root.querySelector<HTMLButtonElement>("button[data-action='notice.accept']")?.click();
    expect(onAction).toHaveBeenCalledWith({ type: "notice.accept" });
  });
});
