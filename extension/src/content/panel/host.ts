import { type MountedPanel, mountPanel, safeRender } from "./mount.ts";
import { createPanelView, type PanelAction, type PanelState, type PanelView } from "./render.ts";

export interface PanelHostDeps {
  document: Document;
  now: () => number;
  onAction: (action: PanelAction) => void;
  onRenderError: (error: unknown) => void;
}

/** Ciclo de vida del panel en la página: montar, pintar, quitar y detectar si ML lo sacó. */
export function createPanelHost(deps: PanelHostDeps) {
  let panel: { mounted: MountedPanel; view: PanelView } | null = null;

  function mount(): void {
    // ML puede volver a renderizar el bloque donde está el panel (p. ej. al cambiar de variante):
    // si el host quedó fuera del documento, se monta de nuevo.
    if (panel?.mounted.host.isConnected) return;
    const mounted = mountPanel(deps.document);
    panel = {
      mounted,
      view: createPanelView(mounted.root, { now: deps.now, onAction: deps.onAction }),
    };
  }

  /**
   * Quita el panel y olvida la referencia: así un host que ML sacó del documento deja de contar
   * como «desmontado por ML» y el sondeo no lo trata como un cambio una y otra vez.
   */
  function unmount(): void {
    panel?.mounted.host.remove();
    panel = null;
  }

  function show(state: PanelState): void {
    if (!panel) return;
    const { mounted, view } = panel;
    safeRender(mounted.root, () => view.show(state), deps.onRenderError);
  }

  function clear(): void {
    panel?.mounted.root.replaceChildren();
  }

  /** True si el panel se montó y ML lo sacó del documento al volver a renderizar su bloque. */
  function isDetached(): boolean {
    return panel !== null && !panel.mounted.host.isConnected;
  }

  return { mount, unmount, show, clear, isDetached };
}
