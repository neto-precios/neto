import { extractProductPage } from "../adapters/mercadolibre/extract-product-page.ts";
import { consoleLogger } from "../log.ts";
import { createContentController } from "./controller.ts";
import { sendToBackground } from "./messaging.ts";
import { createPageWatcher } from "./page-watcher.ts";
import { type MountedPanel, mountPanel, safeRender } from "./panel/mount.ts";
import {
  createPanelView,
  type PanelAction,
  type PanelState,
  type PanelView,
} from "./panel/render.ts";

// Punto de entrada del content script. Todo va envuelto: un fallo de la extensión nunca debe
// afectar a la página de Mercado Libre (FR-005).
const logger = consoleLogger;
let panel: { mounted: MountedPanel; view: PanelView } | null = null;

const reportRenderError = (error: unknown) =>
  logger.error("panel_render_failed", {
    message: error instanceof Error ? error.message : String(error),
  });

function mount(): void {
  // ML puede volver a renderizar el bloque donde está el panel (p. ej. al cambiar de variante):
  // si el host quedó fuera del documento, se monta de nuevo.
  if (panel?.mounted.host.isConnected) return;
  const mounted = mountPanel(document);
  const onAction = (action: PanelAction) => {
    controller.handleAction(action).catch(reportRenderError);
  };
  panel = { mounted, view: createPanelView(mounted.root, { now: () => Date.now(), onAction }) };
}

function show(state: PanelState): void {
  if (!panel) return;
  const { mounted, view } = panel;
  safeRender(mounted.root, () => view.show(state), reportRenderError);
}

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
  view: { show },
  mount,
  pageUrl: () => location.href,
});

function refresh(): void {
  controller.refresh().catch((error: unknown) => {
    reportRenderError(error);
    if (panel) panel.mounted.root.replaceChildren();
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
    isPanelDetached: () => panel !== null && !panel.mounted.host.isConnected,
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
