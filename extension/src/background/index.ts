import { consoleLogger } from "../log.ts";
import { createApiClient } from "./api-client.ts";
import { createHistoryHandler } from "./history.ts";
import { generateInstallationId } from "./installation.ts";
import { createMessageRouter, type MessageHandlers } from "./message-router.ts";
import { createObservationHandlers } from "./observations.ts";
import { browserNotifications } from "./notifications.ts";
import { createSettingsStore } from "./settings.ts";
import { ensurePollAlarm, onNotificationClicked, POLL_ALARM, pollWatches } from "./watch-poller.ts";
import { createWatchStore } from "./watches.ts";

// Punto de entrada del background: solo conecta las APIs del navegador con los módulos.
const logger = consoleLogger;
const storage = chrome.storage.local;
const settings = createSettingsStore({
  storage,
  logger,
  newInstallationId: generateInstallationId,
});
const api = createApiClient({ fetch: (...args) => fetch(...args), apiOrigin: __API_ORIGIN__ });
const clock = { now: () => Date.now() };
const watches = createWatchStore({ storage, logger, clock });

const publicSettings = async () => {
  const { contributionEnabled, noticeShownAt } = await settings.get();
  return { contributionEnabled, noticeShownAt };
};

const handlers: MessageHandlers = {
  "history.get": createHistoryHandler(api, logger),
  ...createObservationHandlers({
    settings,
    api,
    storage,
    logger,
    clock,
    extensionVersion: __EXTENSION_VERSION__,
  }),
  "settings.get": publicSettings,
  "settings.setContribution": async ({ payload }) => {
    await settings.update({ contributionEnabled: payload.enabled });
    return { ok: true };
  },
  "watch.add": async ({ payload }) => watches.add(payload),
  "watch.remove": async ({ payload }) => {
    await watches.remove(payload.variantId);
    return { ok: true };
  },
  "watch.get": async ({ payload }) => watches.get(payload.variantId),
  "watch.list": async () => watches.list(),
  "notice.markShown": async () => {
    await settings.update({ noticeShownAt: clock.now() });
    return { ok: true };
  },
};

const route = createMessageRouter(handlers, logger);

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  route(message).then((result) => sendResponse(result.handled ? result.response : undefined));
  return true; // respuesta asíncrona
});

// R19: el aviso de primer uso se abre al instalar (el panel lo repite si esta pestaña se cierra).
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install")
    void chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") });
});

// Seguimientos (R17): sondeo horario con alarmas, que sobreviven a la suspensión del service worker.
const poll = () =>
  pollWatches({
    watches,
    getLatest: (ids) => api.getLatest(ids),
    notifications: browserNotifications,
    clock,
    logger,
  });

void ensurePollAlarm(chrome.alarms).catch((error: unknown) =>
  logger.error("poll_alarm_failed", { message: String(error) }),
);
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === POLL_ALARM) void poll();
});
chrome.notifications.onClicked.addListener((id) => {
  void onNotificationClicked(id, { watches, openTab: (url) => chrome.tabs.create({ url }) });
});

// Solo para desarrollo y e2e (`npm run dev:fire-alarm`): dispara el sondeo sin esperar a la alarma.
(globalThis as { __netoPollWatches?: () => Promise<void> }).__netoPollWatches = poll;
