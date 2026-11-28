// Montaje del panel en la página sin tocar los nodos de ML (FR-005): un host propio con Shadow DOM
// insertado después del contenedor de precio o, si no existe, flotante.

const HOST_SELECTOR = "div[data-neto-panel]";
const PRICE_CONTAINER = ".ui-pdp-price__main-container";

export interface MountedPanel {
  host: HTMLElement;
  root: ShadowRoot;
}

const roots = new WeakMap<HTMLElement, ShadowRoot>();

export function mountPanel(doc: Document): MountedPanel {
  const existing = doc.querySelector<HTMLElement>(HOST_SELECTOR);
  const existingRoot = existing ? roots.get(existing) : undefined;
  if (existing && existingRoot) return { host: existing, root: existingRoot };

  const host = doc.createElement("div");
  const anchor = doc.querySelector(PRICE_CONTAINER);
  if (anchor) {
    host.dataset.netoPanel = "inline";
    anchor.after(host);
  } else {
    host.dataset.netoPanel = "floating";
    doc.body.append(host);
  }
  // Modo cerrado: los scripts de la página no pueden leer ni alterar el panel.
  const root = host.attachShadow({ mode: "closed" });
  roots.set(host, root);
  return { host, root };
}

/** Ejecuta un renderizado; si falla, deja el panel vacío en vez de propagar el error. */
export function safeRender(
  root: ShadowRoot,
  render: () => void,
  onError?: (error: unknown) => void,
): void {
  try {
    render();
  } catch (error) {
    root.replaceChildren();
    onError?.(error);
  }
}
