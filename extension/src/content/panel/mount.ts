// Montaje del panel en la página sin tocar los nodos de ML (FR-005): un host propio con Shadow DOM
// insertado después del contenedor de precio o, si no existe, flotante.

const HOST_SELECTOR = "div[data-neto-panel]";
const PRICE_CONTAINER = ".ui-pdp-price__main-container";

export interface MountedPanel {
  host: HTMLElement;
  root: ShadowRoot;
}

export function mountPanel(doc: Document): MountedPanel {
  const existing = doc.querySelector<HTMLElement>(HOST_SELECTOR);
  if (existing?.shadowRoot) return { host: existing, root: existing.shadowRoot };

  const host = doc.createElement("div");
  const anchor = doc.querySelector(PRICE_CONTAINER);
  if (anchor) {
    host.dataset.netoPanel = "inline";
    anchor.after(host);
  } else {
    host.dataset.netoPanel = "floating";
    doc.body.append(host);
  }
  // Modo abierto: el panel solo muestra datos públicos y así es accesible para tecnologías de
  // apoyo y para los e2e. El aislamiento de estilos es el mismo que en modo cerrado.
  return { host, root: host.attachShadow({ mode: "open" }) };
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
