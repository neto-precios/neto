import type { HistoryGetResponse, PageExtraction } from "@neto/shared";
import type { PanelState } from "./panel/render.ts";
import type { SendMessage } from "./messaging.ts";

export interface ContentControllerDeps {
  extract: () => PageExtraction;
  send: SendMessage;
  view: { show(state: PanelState): void };
  /** Monta el panel la primera vez que hay algo que mostrar. */
  mount: () => void;
}

/**
 * Orquesta una extracción: panel en `loading` de inmediato, historial después. Cada `refresh`
 * invalida las respuestas pendientes de los anteriores, para no mostrar nunca datos de otra variante.
 */
export function createContentController(deps: ContentControllerDeps) {
  let generation = 0;

  async function refresh(): Promise<void> {
    const mine = ++generation;
    const extraction = deps.extract();
    if (!extraction.ok && extraction.reason === "not_product_page") return;
    deps.mount();
    if (!extraction.ok) {
      deps.view.show({ kind: "uncertain" });
      return;
    }
    deps.view.show({ kind: "loading" });
    const [response, settings] = await Promise.all([
      deps.send({
        type: "history.get",
        payload: { product: extraction.product, variantKey: extraction.variant.key },
      }),
      deps.send({ type: "settings.get", payload: {} }),
    ]);
    if (mine !== generation) return;
    deps.view.show(historyState(response, settings?.contributionEnabled ?? true));
  }

  return { refresh };
}

function historyState(
  response: HistoryGetResponse | undefined,
  contributionEnabled: boolean,
): PanelState {
  if (!response?.ok) return { kind: "unavailable" };
  return { kind: "history", history: response.history, contributionEnabled };
}
