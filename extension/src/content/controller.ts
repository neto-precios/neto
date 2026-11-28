import type {
  HistoryGetResponse,
  PageExtraction,
  PageExtractionOk,
  PublicSettings,
} from "@neto/shared";
import type { SendMessage } from "./messaging.ts";
import type { PanelAction, PanelState } from "./panel/render.ts";

export interface ContentControllerDeps {
  extract: () => PageExtraction;
  send: SendMessage;
  view: { show(state: PanelState): void };
  /** Monta el panel la primera vez que hay algo que mostrar. */
  mount: () => void;
}

/**
 * Orquesta una extracción: panel en `loading` de inmediato, historial (o aviso de primer uso)
 * después y, por último, la observación. Cada `refresh` invalida las respuestas pendientes de los
 * anteriores, para no mostrar nunca datos de otra variante.
 */
export function createContentController(deps: ContentControllerDeps) {
  let generation = 0;

  async function refresh(): Promise<void> {
    const mine = ++generation;
    const extraction = deps.extract();
    if (!extraction.ok) {
      await handleFailure(extraction);
      return;
    }
    deps.mount();
    deps.view.show({ kind: "loading" });
    const [response, settings] = await Promise.all([
      deps.send({
        type: "history.get",
        payload: { product: extraction.product, variantKey: extraction.variant.key },
      }),
      deps.send({ type: "settings.get", payload: {} }),
    ]);
    if (mine !== generation) return;
    deps.view.show(panelState(response, settings, extraction));
    // El background decide si se envía (aviso aceptado, contribución activada).
    await deps.send({ type: "observation.submit", payload: extraction });
  }

  async function handleFailure(extraction: Extract<PageExtraction, { ok: false }>): Promise<void> {
    if (extraction.reason === "not_product_page") return;
    // Solo la variante incierta tiene un estado propio (R7); con otros fallos no se sabe qué producto
    // es y el panel no se monta.
    if (extraction.reason === "variant_ambiguous") {
      deps.mount();
      deps.view.show({ kind: "uncertain" });
    }
    await deps.send({
      type: "extraction.failed",
      payload: { reason: extraction.reason, pageKind: extraction.pageKind },
    });
  }

  async function handleAction(action: PanelAction): Promise<void> {
    if (action.type === "notice.accept") await deps.send({ type: "notice.markShown", payload: {} });
    if (action.type === "contribution.set") {
      await deps.send({
        type: "settings.setContribution",
        payload: { enabled: Boolean(action.enabled) },
      });
    }
  }

  return { refresh, handleAction };
}

function panelState(
  response: HistoryGetResponse | undefined,
  settings: PublicSettings | undefined,
  extraction: PageExtractionOk,
): PanelState {
  const contributionEnabled = settings?.contributionEnabled ?? true;
  if (settings && settings.noticeShownAt === null) return { kind: "notice", contributionEnabled };
  if (!response?.ok) return { kind: "unavailable" };
  const page = {
    price: extraction.price,
    advertisedPrevious: extraction.context.advertisedPrevious,
  };
  return { kind: "history", history: response.history, contributionEnabled, page };
}
