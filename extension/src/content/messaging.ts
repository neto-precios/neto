import type { MessageOf, MessageResponses, MessageType } from "@neto/shared";

/** Envío tipado al background. `undefined` si el background no respondió (p. ej. se reinició). */
export type SendMessage = <T extends MessageType>(
  message: MessageOf<T>,
) => Promise<MessageResponses[T] | undefined>;

export const sendToBackground: SendMessage = async (message) => {
  try {
    return await chrome.runtime.sendMessage(message);
  } catch {
    return undefined;
  }
};
