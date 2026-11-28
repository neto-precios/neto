import { consoleLogger } from "../log.ts";
import { createApiClient } from "./api-client.ts";
import { createHistoryHandler } from "./history.ts";
import { createMessageRouter, type MessageHandlers } from "./message-router.ts";
import { createSettingsStore } from "./settings.ts";

// Punto de entrada del background: solo conecta las APIs del navegador con los módulos.
const logger = consoleLogger;
const settings = createSettingsStore({
  storage: chrome.storage.local,
  logger,
  newInstallationId: () => crypto.randomUUID(),
});
const api = createApiClient({
  fetch: (...args) => fetch(...args),
  apiOrigin: __API_ORIGIN__,
});

const handlers: MessageHandlers = {
  "history.get": createHistoryHandler(api, logger),
  "settings.get": async () => {
    const { contributionEnabled, noticeShownAt } = await settings.get();
    return { contributionEnabled, noticeShownAt };
  },
};

const route = createMessageRouter(handlers, logger);

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  route(message).then((result) => sendResponse(result.handled ? result.response : undefined));
  return true; // respuesta asíncrona
});
