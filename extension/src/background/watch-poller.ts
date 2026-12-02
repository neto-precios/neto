import { decideAlert, type LatestResponse, MAX_LATEST_BATCH, type Watch } from "@neto/shared";
import { formatMoney } from "../format.ts";
import type { Logger } from "../log.ts";
import type { WatchStore } from "./watches.ts";

export const POLL_ALARM = "neto-watch-poll";
export const POLL_PERIOD_MINUTES = 60;
const NOTIFICATION_PREFIX = "neto-watch:";

export interface PollDeps {
  watches: WatchStore;
  /** `POST /v1/variants/latest`: solo IDs de variante, nunca el ID de instalación (R17). */
  getLatest: (variantIds: string[]) => Promise<LatestResponse>;
  notifications: {
    create(id: string, options: { title: string; message: string }): Promise<unknown>;
  };
  clock: { now(): number };
  logger: Logger;
}

export interface AlarmsApi {
  get(name: string): Promise<{ periodInMinutes?: number } | undefined | null>;
  create(name: string, info: { periodInMinutes: number }): Promise<void> | void;
}

/**
 * Crea la alarma de sondeo solo si falta (o cambió su periodo). Se llama en cada arranque del
 * service worker; recrearla siempre reiniciaría la cuenta atrás y, con despertares frecuentes,
 * el sondeo no llegaría a ejecutarse nunca.
 */
export async function ensurePollAlarm(alarms: AlarmsApi): Promise<void> {
  const existing = await alarms.get(POLL_ALARM);
  if (existing?.periodInMinutes === POLL_PERIOD_MINUTES) return;
  await alarms.create(POLL_ALARM, { periodInMinutes: POLL_PERIOD_MINUTES });
}

/** Sondeo horario: actualiza los últimos precios conocidos y avisa una vez por bajada (FR-017). */
export async function pollWatches(deps: PollDeps): Promise<void> {
  const watches = await deps.watches.list();
  for (let i = 0; i < watches.length; i += MAX_LATEST_BATCH) {
    await pollBatch(deps, watches.slice(i, i + MAX_LATEST_BATCH));
  }
}

/** Un lote fallido se registra y no interrumpe los demás. */
async function pollBatch(deps: PollDeps, batch: Watch[]): Promise<void> {
  let response: LatestResponse;
  try {
    response = await deps.getLatest(batch.map((w) => w.variantId));
  } catch (error) {
    deps.logger.warn("watch_poll_failed", {
      batchSize: batch.length,
      message: error instanceof Error ? error.message : String(error),
    });
    return;
  }
  for (const latest of response.variants) {
    const watch = batch.find((w) => w.variantId === latest.variantId);
    if (watch) await applyLatest(deps, watch, latest);
  }
}

async function applyLatest(
  deps: PollDeps,
  watch: Watch,
  latest: LatestResponse["variants"][number],
): Promise<void> {
  if (!latest.latest) return;
  const decision = decideAlert(watch, latest.latest, latest.previous?.price ?? null);
  await deps.watches.update(watch.variantId, {
    lastKnownPriceMinor: latest.latest.price.minor,
    lastKnownAt: latest.latest.at,
    ...(decision.notify ? { lastNotifiedPriceMinor: decision.price.minor } : {}),
  });
  if (!decision.notify) return;
  const label = watch.attributesLabel ? `${watch.title} (${watch.attributesLabel})` : watch.title;
  const reference =
    watch.targetPriceMinor !== null
      ? `tu objetivo: ${formatMoney({ minor: watch.targetPriceMinor, currency: watch.currency })}`
      : `antes ${formatMoney(latest.previous?.price ?? decision.price)}`;
  await deps.notifications.create(`${NOTIFICATION_PREFIX}${watch.variantId}`, {
    title: `Bajó de precio: ${label}`,
    message: `Ahora cuesta ${formatMoney(decision.price)} (${reference})`,
  });
}

/** Clic en una notificación propia: abre la página del producto. */
export async function onNotificationClicked(
  notificationId: string,
  deps: { watches: WatchStore; openTab: (url: string) => Promise<unknown> },
): Promise<void> {
  if (!notificationId.startsWith(NOTIFICATION_PREFIX)) return;
  const watch = await deps.watches.get(notificationId.slice(NOTIFICATION_PREFIX.length));
  if (watch) await deps.openTab(watch.productUrl);
}
