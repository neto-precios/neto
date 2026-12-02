import {
  type ExtractionFailureRequest,
  type MessageOf,
  type MessageResponses,
  type ObservationRequest,
  ObservationRequestSchema,
  type PageExtractionOk,
} from "@neto/shared";
import * as v from "valibot";
import { PARSER_VERSION } from "../adapters/mercadolibre/extract-product-page.ts";
import type { Logger } from "../log.ts";
import type { SettingsStore } from "./settings.ts";
import type { KeyValueStorage } from "./storage.ts";

export const FAILURE_THROTTLE_MS = 3_600_000;
const THROTTLE_KEY = "extractionFailureSentAt";
// No son fallos del adaptador: una página que no es de producto o sin stock es lo esperado.
const NOT_REPORTED = new Set(["not_product_page", "out_of_stock"]);

/**
 * Petición de observación a partir de la extracción. Se valida con el esquema cerrado del contrato:
 * cualquier campo fuera de la lista blanca hace fallar el envío en lugar de filtrarse (FR-007).
 */
export function buildObservationRequest(
  extraction: PageExtractionOk,
  installationId: string,
  now: number,
  extensionVersion: string,
): ObservationRequest {
  return v.parse(ObservationRequestSchema, {
    installationId,
    clientObservedAt: now,
    product: extraction.product,
    variant: extraction.variant,
    price: extraction.price,
    context: extraction.context,
    parserVersion: PARSER_VERSION,
    extensionVersion,
  });
}

export interface ObservationDeps {
  settings: SettingsStore;
  api: {
    postObservation(body: ObservationRequest): Promise<202 | 200 | 429>;
    postExtractionFailure(body: ExtractionFailureRequest): Promise<void>;
  };
  storage: KeyValueStorage;
  logger: Logger;
  clock: { now(): number };
  extensionVersion: string;
}

const RESULT_BY_STATUS = { 202: "sent", 200: "duplicate", 429: "rate_limited" } as const;

export function createObservationHandlers(deps: ObservationDeps) {
  async function submit(
    message: MessageOf<"observation.submit">,
  ): Promise<MessageResponses["observation.submit"]> {
    const settings = await deps.settings.get();
    // FR-010 / R19: nada sale de la extensión antes de que la persona haya visto el aviso.
    if (settings.noticeShownAt === null) return { result: "skipped_notice_pending" };
    if (!settings.contributionEnabled) return { result: "skipped_disabled" };
    try {
      const body = buildObservationRequest(
        message.payload,
        settings.installationId,
        deps.clock.now(),
        deps.extensionVersion,
      );
      return { result: RESULT_BY_STATUS[await deps.api.postObservation(body)] };
    } catch (error) {
      deps.logger.warn("observation_failed", {
        message: error instanceof Error ? error.message : String(error),
      });
      return { result: "failed" };
    }
  }

  async function extractionFailed(
    message: MessageOf<"extraction.failed">,
  ): Promise<MessageResponses["extraction.failed"]> {
    const { reason, pageKind } = message.payload;
    const settings = await deps.settings.get();
    if (
      NOT_REPORTED.has(reason) ||
      !settings.contributionEnabled ||
      settings.noticeShownAt === null
    ) {
      return { result: "skipped" };
    }
    const sentAt = ((await deps.storage.get(THROTTLE_KEY))[THROTTLE_KEY] ?? {}) as Record<
      string,
      number
    >;
    const now = deps.clock.now();
    if (now - (sentAt[reason] ?? Number.NEGATIVE_INFINITY) < FAILURE_THROTTLE_MS)
      return { result: "throttled" };
    await deps.storage.set({ [THROTTLE_KEY]: { ...sentAt, [reason]: now } });
    try {
      await deps.api.postExtractionFailure({
        siteId: "MLM",
        pageKind: pageKind ?? "unknown",
        reason,
        parserVersion: PARSER_VERSION,
        extensionVersion: deps.extensionVersion,
      });
      return { result: "sent" };
    } catch (error) {
      deps.logger.warn("extraction_failure_report_failed", {
        reason,
        message: error instanceof Error ? error.message : String(error),
      });
      return { result: "skipped" };
    }
  }

  return { "observation.submit": submit, "extraction.failed": extractionFailed };
}
