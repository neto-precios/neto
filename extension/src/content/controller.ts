import type {
  HistoryGetResponse,
  HistoryResponse,
  PageExtraction,
  PageExtractionOk,
  PublicSettings,
  Watch,
  WatchAddPayload,
} from "@neto/shared";
import type { SendMessage } from "./messaging.ts";
import type { FollowState, PanelAction, PanelState } from "./panel/render.ts";

export interface ContentControllerDeps {
  extract: () => PageExtraction;
  send: SendMessage;
  view: { show(state: PanelState): void };
  /** Monta el panel la primera vez que hay algo que mostrar. */
  mount: () => void;
  /** Quita el panel (si lo hay): tras una extracción fallida no debe quedar el producto anterior. */
  unmount: () => void;
  /** URL de la página: es el enlace de la notificación de un seguimiento. */
  pageUrl: () => string;
}

type FollowPayload = Omit<WatchAddPayload, "targetPriceMinor">;

/**
 * Orquesta una extracción: panel en `loading` de inmediato, historial (o aviso de primer uso)
 * después y, por último, la observación. Cada `refresh` invalida las respuestas pendientes de los
 * anteriores, para no mostrar nunca datos de otra variante.
 */
export function createContentController(deps: ContentControllerDeps) {
  let generation = 0;
  let follow: FollowPayload | null = null;
  let limitReached = false;
  // Evita reenviar la misma observación al repintar el panel (seguir, ajustes…).
  let lastSubmitted: string | null = null;
  // Evita reenviar el mismo fallo mientras la página no cambie (repintados, mutaciones de ML…).
  let lastFailure: string | null = null;

  async function refresh(): Promise<void> {
    const mine = ++generation;
    const extraction = deps.extract();
    if (!extraction.ok) {
      follow = null;
      await handleFailure(extraction);
      return;
    }
    lastFailure = null;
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
    const followState = response?.ok ? await loadFollow(response.history, extraction) : undefined;
    if (mine !== generation) return;
    deps.view.show(panelState(response, settings, extraction, followState));
    await submitOnce(extraction);
  }

  async function loadFollow(
    history: HistoryResponse,
    extraction: PageExtractionOk,
  ): Promise<FollowState> {
    follow = {
      variantId: history.variantId,
      productUrl: deps.pageUrl(),
      title: extraction.context.title,
      attributesLabel: extraction.variant.attributes
        ? Object.values(extraction.variant.attributes).join(", ")
        : null,
      currency: extraction.price.currency,
    };
    const watching: Watch | null =
      (await deps.send({ type: "watch.get", payload: { variantId: follow.variantId } })) ?? null;
    const state: FollowState = {
      watching,
      payload: follow,
      ...(limitReached ? { limitReached: true } : {}),
    };
    limitReached = false;
    return state;
  }

  async function submitOnce(extraction: PageExtractionOk): Promise<void> {
    const key = `${extraction.product.mlId}:${extraction.variant.key}:${extraction.price.minor}`;
    if (key === lastSubmitted) return;
    const response = await deps.send({ type: "observation.submit", payload: extraction });
    // Solo se recuerda si el background la procesó: si el aviso estaba pendiente, se reintenta.
    if (
      response &&
      response.result !== "skipped_notice_pending" &&
      response.result !== "skipped_disabled"
    )
      lastSubmitted = key;
  }

  async function handleFailure(extraction: Extract<PageExtraction, { ok: false }>): Promise<void> {
    // Solo la variante incierta tiene un estado propio (R7); con otros fallos no se sabe qué producto
    // es, así que se quita el panel: si venía de una navegación sin recarga, mostraría el historial
    // y el botón «Seguir» del producto anterior.
    if (extraction.reason === "variant_ambiguous") {
      deps.mount();
      deps.view.show({ kind: "uncertain" });
    } else {
      deps.unmount();
    }
    if (extraction.reason === "not_product_page") return;
    const key = `${deps.pageUrl()}|${extraction.reason}|${extraction.pageKind}`;
    if (key === lastFailure) return;
    lastFailure = key;
    await deps.send({
      type: "extraction.failed",
      payload: { reason: extraction.reason, pageKind: extraction.pageKind },
    });
  }

  async function handleAction(action: PanelAction): Promise<void> {
    switch (action.type) {
      case "notice.accept":
        await deps.send({ type: "notice.markShown", payload: {} });
        return;
      case "contribution.set":
        await deps.send({
          type: "settings.setContribution",
          payload: { enabled: Boolean(action.enabled) },
        });
        return;
      case "watch.add":
        if (!follow) return;
        limitReached =
          (
            await deps.send({
              type: "watch.add",
              payload: {
                ...follow,
                targetPriceMinor: (action.targetPriceMinor as number | null) ?? null,
              },
            })
          )?.ok === false;
        await refresh();
        return;
      case "watch.remove":
        if (!follow) return;
        await deps.send({ type: "watch.remove", payload: { variantId: follow.variantId } });
        await refresh();
        return;
    }
  }

  return { refresh, handleAction };
}

function panelState(
  response: HistoryGetResponse | undefined,
  settings: PublicSettings | undefined,
  extraction: PageExtractionOk,
  follow: FollowState | undefined,
): PanelState {
  const contributionEnabled = settings?.contributionEnabled ?? true;
  if (settings && settings.noticeShownAt === null) return { kind: "notice", contributionEnabled };
  if (!response?.ok) return { kind: "unavailable" };
  const page = {
    price: extraction.price,
    advertisedPrevious: extraction.context.advertisedPrevious,
  };
  return {
    kind: "history",
    history: response.history,
    contributionEnabled,
    page,
    ...(follow ? { follow } : {}),
  };
}
