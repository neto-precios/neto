import { consoleLogger } from "../log.ts";
import { createApiClient } from "./api-client.ts";
import { createHistoryHandler } from "./history.ts";
import { generateInstallationId } from "./installation.ts";
import { createMessageRouter, type MessageHandlers } from "./message-router.ts";
import { createObservationHandlers } from "./observations.ts";
import { createSettingsStore } from "./settings.ts";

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
