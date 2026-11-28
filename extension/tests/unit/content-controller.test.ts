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
) {
  const shown: Array<{ kind: string }> = [];
  const send = vi.fn(async (message: { type: string }) => {
    if (message.type === "history.get") return historyResponse;
    if (message.type === "settings.get") return { contributionEnabled: true, noticeShownAt: 1 };
    return undefined;
  });
  const controller = createContentController({
    extract: () => extraction,
    send: send as never,
    view: { show: (state) => shown.push(state) },
    mount: () => undefined,
  });
  return { controller, shown, send };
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
    });
    const first = controller.refresh();
    await controller.refresh();
    resolveFirst({ ok: true, history: { ...history([]), variantId: "graphite" } });
    await first;
    expect(shown.filter((s) => s.kind === "history").map((s) => s.history?.variantId)).toEqual([
      "rosa",
    ]);
  });
});
