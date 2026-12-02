import type { HistoryGetResponse, MessageOf } from "@neto/shared";
import type { Logger } from "../log.ts";
import { ApiError, type ApiClient } from "./api-client.ts";

/** `history.get`: cualquier fallo de red o de contrato se convierte en `unavailable` (FR-020). */
export function createHistoryHandler(api: Pick<ApiClient, "getHistory">, logger: Logger) {
  return async (message: MessageOf<"history.get">): Promise<HistoryGetResponse> => {
    try {
      const history = await api.getHistory(message.payload.product, message.payload.variantKey);
      return { ok: true, history };
    } catch (error) {
      const detail =
        error instanceof ApiError
          ? { operation: error.operation, kind: error.kind, status: error.status }
          : { message: String(error) };
      logger.warn("history_unavailable", detail);
      return { ok: false, error: "unavailable" };
    }
  };
}
