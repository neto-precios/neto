import { extractProductPage } from "../adapters/mercadolibre/extract-product-page.ts";
import { consoleLogger } from "../log.ts";
import { createContentController } from "./controller.ts";
import { sendToBackground } from "./messaging.ts";
import { createPageWatcher } from "./page-watcher.ts";
import { createPanelHost } from "./panel/host.ts";

// Punto de entrada del content script. Todo va envuelto: un fallo de la extensión nunca debe
// afectar a la página de Mercado Libre (FR-005).
const logger = consoleLogger;

const reportRenderError = (error: unknown) =>
  logger.error("panel_render_failed", {
    message: error instanceof Error ? error.message : String(error),
  });

const panel = createPanelHost({
  document,
  now: () => Date.now(),
  onAction: (action) => {
    controller.handleAction(action).catch(reportRenderError);
  },
  onRenderError: reportRenderError,
});

const controller = createContentController({
  extract: () => {
    const extraction = extractProductPage(document, new URL(location.href));
    // Diagnóstico sin datos personales: solo el motivo y el tipo de página.
    if (!extraction.ok && extraction.reason !== "not_product_page")
      logger.warn("extraction_failed", {
        reason: extraction.reason,
        pageKind: extraction.pageKind,
      });
    return extraction;
  },
  send: sendToBackground,
  view: { show: panel.show },
  mount: panel.mount,
  unmount: panel.unmount,
  pageUrl: () => location.href,
});

function refresh(): void {
  controller.refresh().catch((error: unknown) => {
    reportRenderError(error);
    panel.clear();
  });
}

try {
  logger.info("content_loaded");
  refresh();
  createPageWatcher({
    window,
    document,
    location,
    isVisible: () => document.visibilityState === "visible",
    isPanelDetached: panel.isDetached,
    onChange: refresh,
  }).start();
  // settings.changed: aceptar el aviso o cambiar la contribución vuelve a pintar el panel (y, si
  // procede, envía la observación de esta visita).
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && "settings" in changes) refresh();
  });
} catch (error) {
  reportRenderError(error);
}
