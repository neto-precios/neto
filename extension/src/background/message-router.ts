import {
  type ExtensionMessage,
  ExtensionMessageSchema,
  type MessageOf,
  type MessageResponses,
  type MessageType,
} from "@neto/shared";
import * as v from "valibot";
import type { Logger } from "../log.ts";

export type MessageHandlers = {
  [T in MessageType]?: (message: MessageOf<T>) => Promise<MessageResponses[T]>;
};

export type RouteResult = { handled: true; response: unknown } | { handled: false };

/**
 * Valida cada mensaje entrante y lo despacha a su manejador. Un mensaje inválido o un manejador
 * que falla se registran y no se responden: nunca se propaga una excepción al emisor.
 */
export function createMessageRouter(handlers: MessageHandlers, logger: Logger) {
  return async function route(raw: unknown): Promise<RouteResult> {
    const parsed = v.safeParse(ExtensionMessageSchema, raw);
    if (!parsed.success) {
      const type =
        typeof raw === "object" && raw !== null && "type" in raw ? String(raw.type) : null;
      logger.warn("message_invalid", { type, issue: parsed.issues[0]?.message });
      return { handled: false };
    }
    const message: ExtensionMessage = parsed.output;
    const handler = handlers[message.type] as
      | ((m: ExtensionMessage) => Promise<unknown>)
      | undefined;
    if (!handler) {
      logger.warn("message_unhandled", { type: message.type });
      return { handled: false };
    }
    try {
      return { handled: true, response: await handler(message) };
    } catch (error) {
      logger.error("message_handler_failed", {
        type: message.type,
        message: error instanceof Error ? error.message : String(error),
      });
      return { handled: false };
    }
  };
}
