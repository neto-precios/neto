import type { PageExtraction } from "@neto/shared";
import { describe, expect, it, vi } from "vitest";
import { createContentController } from "../../src/content/controller.ts";
import { history, hp } from "../support/history.ts";

const okExtraction: PageExtraction = {
  ok: true,
  product: {
    siteId: "MLM",
    kind: "catalog",
    mlId: "MLM47104346",
    linkedItemId: null,
    linkedCatalogId: null,
  },
  variant: { key: "MLM51032045", attributes: null },
  price: { minor: 709900, currency: "MXN" },
  context: {
    title: "X",
    sellerId: null,
    advertisedPrevious: null,
    discountLabel: null,
    availability: "in_stock",
  },
  sourcesAgreeing: ["json_ld", "dom"],
};

function setup(
  extraction: PageExtraction,
  historyResponse: unknown = { ok: true, history: history([hp(1, 1000)]) },
  settings: unknown = { contributionEnabled: true, noticeShownAt: 1 },
  watchAddResponse: unknown = { ok: true },
) {
  const shown: Array<{ kind: string }> = [];
  const send = vi.fn(async (message: { type: string }) => {
    if (message.type === "history.get") return historyResponse;
    if (message.type === "settings.get") return settings;
    if (message.type === "watch.get") return null;
    if (message.type === "watch.add") return watchAddResponse;
    return undefined;
  });
  const unmount = vi.fn();
  const controller = createContentController({
    extract: () => extraction,
    send: send as never,
    view: { show: (state) => shown.push(state) },
    mount: () => undefined,
    unmount,
    pageUrl: () => "https://www.mercadolibre.com.mx/x/p/MLM51032045",
  });
  return { controller, shown, send, unmount };
}

describe("content controller", () => {
  it("con extracción correcta muestra loading y luego el historial", async () => {
    const { controller, shown, send } = setup(okExtraction);
    await controller.refresh();
    expect(shown.map((s) => s.kind)).toEqual(["loading", "history"]);
    expect(send).toHaveBeenCalledWith({
      type: "history.get",
      payload: {
        product: okExtraction.ok ? okExtraction.product : null,
        variantKey: "MLM51032045",
      },
    });
  });

  it("una variante incierta muestra uncertain y no pide historial (R7)", async () => {
    const { controller, shown, send } = setup({
      ok: false,
      reason: "variant_ambiguous",
      pageKind: "catalog",
    });
    await controller.refresh();
    expect(shown.at(-1)?.kind).toBe("uncertain");
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: "history.get" }));
    expect(send).toHaveBeenCalledWith({
      type: "extraction.failed",
      payload: { reason: "variant_ambiguous", pageKind: "catalog" },
    });
  });

  it("fuera de una página de producto no monta nada", async () => {
    const { controller, shown } = setup({ ok: false, reason: "not_product_page", pageKind: null });
    await controller.refresh();
    expect(shown).toEqual([]);
  });

  it("un historial no disponible muestra unavailable", async () => {
    const { controller, shown } = setup(okExtraction, { ok: false, error: "unavailable" });
    await controller.refresh();
    expect(shown.at(-1)?.kind).toBe("unavailable");
  });

  it("sin respuesta del background muestra unavailable", async () => {
    const { controller, shown } = setup(okExtraction, null);
    await controller.refresh();
    expect(shown.at(-1)?.kind).toBe("unavailable");
  });

  it("si llega una respuesta de una extracción anterior, se descarta", async () => {
    let resolveFirst: (value: unknown) => void = () => {};
    const extractions = [
      okExtraction,
      { ...okExtraction, variant: { key: "MLM47112282", attributes: null } },
    ];
    const shown: Array<{ kind: string; history?: { variantId: string } }> = [];
    let call = 0;
    const controller = createContentController({
      extract: () => extractions[call++] as PageExtraction,
      send: (async (message: { type: string; payload: { variantKey?: string } }) => {
        if (message.type !== "history.get") return { contributionEnabled: true, noticeShownAt: 1 };
        if (message.payload.variantKey === "MLM51032045")
          return new Promise((resolve) => (resolveFirst = resolve));
        return { ok: true, history: { ...history([]), variantId: "rosa" } };
      }) as never,
      view: { show: (state) => shown.push(state as never) },
      mount: () => undefined,
      unmount: () => undefined,
      pageUrl: () => "https://www.mercadolibre.com.mx/x",
    });
    const first = controller.refresh();
    await controller.refresh();
    resolveFirst({ ok: true, history: { ...history([]), variantId: "graphite" } });
    await first;
    expect(shown.filter((s) => s.kind === "history").map((s) => s.history?.variantId)).toEqual([
      "rosa",
    ]);
  });

  it("tras mostrar el historial envía la observación", async () => {
    const { controller, send } = setup(okExtraction);
    await controller.refresh();
    expect(send).toHaveBeenCalledWith({ type: "observation.submit", payload: okExtraction });
  });

  it("una extracción fallida se reporta; sin variante incierta no se monta el panel", async () => {
    const { controller, shown, send } = setup({
      ok: false,
      reason: "price_sources_disagree",
      pageKind: "item",
    });
    await controller.refresh();
    expect(shown).toEqual([]);
    expect(send).toHaveBeenCalledWith({
      type: "extraction.failed",
      payload: { reason: "price_sources_disagree", pageKind: "item" },
    });
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: "observation.submit" }));
  });

  it("muestra el aviso de primer uso mientras no se haya aceptado", async () => {
    const { controller, shown } = setup(okExtraction, undefined, {
      contributionEnabled: true,
      noticeShownAt: null,
    });
    await controller.refresh();
    expect(shown.at(-1)).toEqual({ kind: "notice", contributionEnabled: true });
  });

  it("las acciones del panel se envían al background", async () => {
    const { controller, send } = setup(okExtraction);
    await controller.handleAction({ type: "notice.accept" });
    await controller.handleAction({ type: "contribution.set", enabled: false });
    expect(send).toHaveBeenCalledWith({ type: "notice.markShown", payload: {} });
    expect(send).toHaveBeenCalledWith({
      type: "settings.setContribution",
      payload: { enabled: false },
    });
  });

  it("el estado de historial incluye lo necesario para seguir la variante", async () => {
    const { controller, shown } = setup(okExtraction);
    await controller.refresh();
    expect(shown.at(-1)).toMatchObject({
      kind: "history",
      follow: {
        watching: null,
        payload: {
          variantId: "MLM:catalog:MLM47104346:MLM51032045",
          productUrl: "https://www.mercadolibre.com.mx/x/p/MLM51032045",
          title: "X",
          attributesLabel: null,
          currency: "MXN",
        },
      },
    });
  });

  it("seguir y dejar de seguir se envían al background y vuelven a pintar el panel", async () => {
    const { controller, send, shown } = setup(okExtraction);
    await controller.refresh();
    await controller.handleAction({ type: "watch.add", targetPriceMinor: 650000 });
    expect(send).toHaveBeenCalledWith({
      type: "watch.add",
      payload: expect.objectContaining({
        variantId: "MLM:catalog:MLM47104346:MLM51032045",
        targetPriceMinor: 650000,
      }),
    });
    await controller.handleAction({ type: "watch.remove" });
    expect(send).toHaveBeenCalledWith({
      type: "watch.remove",
      payload: { variantId: "MLM:catalog:MLM47104346:MLM51032045" },
    });
    expect(shown.filter((s) => s.kind === "history").length).toBe(3);
  });

  it("el límite de seguimientos se muestra en el panel", async () => {
    const { controller, shown } = setup(okExtraction, undefined, undefined, {
      ok: false,
      error: "limit_reached",
    });
    await controller.refresh();
    await controller.handleAction({ type: "watch.add", targetPriceMinor: null });
    expect(shown.at(-1)).toMatchObject({ follow: { limitReached: true } });
  });

  describe("tras una navegación sin recarga que deja de extraerse", () => {
    function navigating(failure: PageExtraction) {
      let current: PageExtraction = okExtraction;
      const shown: Array<{ kind: string }> = [];
      const unmount = vi.fn();
      const send = vi.fn(async (message: { type: string }) => {
        if (message.type === "history.get") return { ok: true, history: history([hp(1, 1000)]) };
        if (message.type === "settings.get") return { contributionEnabled: true, noticeShownAt: 1 };
        return null;
      });
      const controller = createContentController({
        extract: () => current,
        send: send as never,
        view: { show: (state) => shown.push(state) },
        mount: () => undefined,
        unmount,
        pageUrl: () => "https://www.mercadolibre.com.mx/x/p/MLM51032045",
      });
      return {
        controller,
        shown,
        send,
        unmount,
        fail: () => {
          current = failure;
        },
        recover: () => {
          current = okExtraction;
        },
      };
    }

    it.each([
      ["not_product_page", null],
      ["out_of_stock", "item"],
      ["price_missing", "catalog"],
      ["price_sources_disagree", "item"],
      ["parse_error", "catalog"],
    ] as const)("con %s quita el panel y olvida la variante a seguir", async (reason, pageKind) => {
      const t = navigating({ ok: false, reason, pageKind } as PageExtraction);
      await t.controller.refresh();
      expect(t.shown.at(-1)?.kind).toBe("history");
      t.fail();
      await t.controller.refresh();
      expect(t.unmount).toHaveBeenCalledTimes(1);
      // El botón «Seguir» del producto anterior ya no puede seguir esa variante.
      await t.controller.handleAction({ type: "watch.add", targetPriceMinor: null });
      expect(t.send).not.toHaveBeenCalledWith(expect.objectContaining({ type: "watch.add" }));
    });

    it("con variante incierta sustituye el panel por uncertain sin quitarlo", async () => {
      const t = navigating({ ok: false, reason: "variant_ambiguous", pageKind: "catalog" });
      await t.controller.refresh();
      t.fail();
      await t.controller.refresh();
      expect(t.unmount).not.toHaveBeenCalled();
      expect(t.shown.at(-1)?.kind).toBe("uncertain");
    });

    it("no reenvía el mismo fallo mientras la página no cambie", async () => {
      const t = navigating({ ok: false, reason: "price_missing", pageKind: "item" });
      t.fail();
      await t.controller.refresh();
      await t.controller.refresh();
      await t.controller.refresh();
      const failures = () =>
        t.send.mock.calls.filter(([m]) => m.type === "extraction.failed").length;
      expect(failures()).toBe(1);
      // Tras una extracción correcta, un nuevo fallo vuelve a reportarse.
      t.recover();
      await t.controller.refresh();
      t.fail();
      await t.controller.refresh();
      expect(failures()).toBe(2);
    });
  });
});
