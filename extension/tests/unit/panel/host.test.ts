import type { PageExtraction } from "@neto/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createContentController } from "../../../src/content/controller.ts";
import { createPageWatcher, POLL_MS } from "../../../src/content/page-watcher.ts";
import { createPanelHost } from "../../../src/content/panel/host.ts";
import { history, hp } from "../../support/history.ts";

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

const PRICE_BLOCK = '<div id="blk"><div class="ui-pdp-price__main-container">7,099</div></div>';

describe("panel host + controller + page-watcher", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = PRICE_BLOCK;
  });

  afterEach(() => vi.useRealTimers());

  function wire() {
    let extraction: PageExtraction = okExtraction;
    const send = vi.fn(async (message: { type: string }) => {
      if (message.type === "history.get") return { ok: true, history: history([hp(1, 1000)]) };
      if (message.type === "settings.get") return { contributionEnabled: true, noticeShownAt: 1 };
      return null;
    });
    const host = createPanelHost({
      document,
      now: () => Date.now(),
      onAction: () => undefined,
      onRenderError: (error) => {
        throw error;
      },
    });
    const controller = createContentController({
      extract: () => extraction,
      send: send as never,
      view: { show: host.show },
      mount: host.mount,
      unmount: host.unmount,
      pageUrl: () => "https://www.mercadolibre.com.mx/x/p/MLM51032045",
    });
    const refresh = vi.fn(() => {
      void controller.refresh();
    });
    const watcher = createPageWatcher({
      window,
      document,
      location: { href: "https://www.mercadolibre.com.mx/x/p/MLM51032045" },
      isVisible: () => true,
      isPanelDetached: host.isDetached,
      onChange: refresh,
    });
    return {
      controller,
      send,
      refresh,
      watcher,
      setExtraction: (next: PageExtraction) => {
        extraction = next;
      },
    };
  }

  it("si ML saca el panel y vuelve a renderizar, lo monta de nuevo una sola vez", async () => {
    const t = wire();
    await t.controller.refresh();
    t.watcher.start();
    expect(document.querySelector("[data-neto-panel]")).not.toBeNull();
    document.body.innerHTML = PRICE_BLOCK; // ML sustituye el bloque (y con él el panel)
    await vi.advanceTimersByTimeAsync(POLL_MS * 6);
    expect(t.refresh).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-neto-panel]")?.isConnected).toBe(true);
    t.watcher.stop();
  });

  it("si ML saca el panel y la extracción falla, no sondea ni reporta el fallo en bucle", async () => {
    const t = wire();
    await t.controller.refresh();
    t.watcher.start();
    document.body.innerHTML = '<div id="blk"></div>'; // ML quita el bloque del precio
    t.setExtraction({ ok: false, reason: "price_missing", pageKind: "catalog" });
    await vi.advanceTimersByTimeAsync(POLL_MS * 10);
    expect(t.refresh).toHaveBeenCalledTimes(1);
    expect(t.send.mock.calls.filter(([m]) => m.type === "extraction.failed")).toHaveLength(1);
    expect(document.querySelector("[data-neto-panel]")).toBeNull();
    t.watcher.stop();
  });

  it("tras una navegación que deja de extraerse, quita el panel del producto anterior", async () => {
    const t = wire();
    await t.controller.refresh();
    expect(document.querySelector("[data-neto-panel]")).not.toBeNull();
    t.setExtraction({ ok: false, reason: "out_of_stock", pageKind: "item" });
    await t.controller.refresh();
    expect(document.querySelector("[data-neto-panel]")).toBeNull();
  });
});
