import * as v from "valibot";
import {
  ExtractionFailureReasonSchema,
  HistoryResponseSchema,
  MoneySchema,
  ObservationContextSchema,
  PageKindSchema,
  ProductRefSchema,
  VariantIdSchema,
  VariantRefSchema,
} from "./api.ts";

// Mensajes entre contextos de la extensión (contracts/extension-messages.md). Todo mensaje
// recibido se valida; ninguno lleva el ID de instalación, que solo conoce el background.

export const PriceSourceSchema = v.picklist(["json_ld", "embedded_state", "dom"]);
export type PriceSource = v.InferOutput<typeof PriceSourceSchema>;

export const PageExtractionOkSchema = v.strictObject({
  ok: v.literal(true),
  product: ProductRefSchema,
  variant: VariantRefSchema,
  price: MoneySchema,
  context: ObservationContextSchema,
  sourcesAgreeing: v.pipe(v.array(PriceSourceSchema), v.minLength(2)),
});
export type PageExtractionOk = v.InferOutput<typeof PageExtractionOkSchema>;

export const PageExtractionFailedSchema = v.strictObject({
  ok: v.literal(false),
  reason: ExtractionFailureReasonSchema,
  pageKind: v.nullable(PageKindSchema),
});
export type PageExtractionFailed = v.InferOutput<typeof PageExtractionFailedSchema>;

export const PageExtractionSchema = v.variant("ok", [
  PageExtractionOkSchema,
  PageExtractionFailedSchema,
]);
export type PageExtraction = v.InferOutput<typeof PageExtractionSchema>;

/** Ajustes visibles para el content script y las páginas de UI (sin `installationId`). */
export const PublicSettingsSchema = v.strictObject({
  contributionEnabled: v.boolean(),
  noticeShownAt: v.nullable(v.number()),
});
export type PublicSettings = v.InferOutput<typeof PublicSettingsSchema>;

const nullableMinor = v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1)));

export const WatchSchema = v.strictObject({
  variantId: VariantIdSchema,
  productUrl: v.pipe(v.string(), v.url()),
  title: v.pipe(v.string(), v.minLength(1), v.maxLength(300)),
  attributesLabel: v.nullable(v.string()),
  currency: v.pipe(v.string(), v.regex(/^[A-Z]{3}$/)),
  targetPriceMinor: nullableMinor,
  lastKnownPriceMinor: nullableMinor,
  lastKnownAt: v.nullable(v.number()),
  lastNotifiedPriceMinor: nullableMinor,
  createdAt: v.number(),
});
export type Watch = v.InferOutput<typeof WatchSchema>;

export const WatchAddPayloadSchema = v.strictObject({
  variantId: VariantIdSchema,
  productUrl: v.pipe(v.string(), v.url()),
  title: v.pipe(v.string(), v.minLength(1), v.maxLength(300)),
  attributesLabel: v.nullable(v.string()),
  currency: v.pipe(v.string(), v.regex(/^[A-Z]{3}$/)),
  targetPriceMinor: nullableMinor,
});
export type WatchAddPayload = v.InferOutput<typeof WatchAddPayloadSchema>;

const empty = v.strictObject({});
const message = <T extends string, P extends v.GenericSchema>(type: T, payload: P) =>
  v.strictObject({ type: v.literal(type), payload });

export const ExtensionMessageSchema = v.variant("type", [
  message(
    "history.get",
    v.strictObject({ product: ProductRefSchema, variantKey: VariantRefSchema.entries.key }),
  ),
  message("observation.submit", PageExtractionOkSchema),
  message(
    "extraction.failed",
    v.strictObject({ reason: ExtractionFailureReasonSchema, pageKind: v.nullable(PageKindSchema) }),
  ),
  message("settings.get", empty),
  // No figura en el contrato original: el interruptor del aviso en el panel y la página de
  // opciones necesitan cambiar la contribución sin acceder al almacenamiento directamente.
  message("settings.setContribution", v.strictObject({ enabled: v.boolean() })),
  message("notice.markShown", empty),
  message("watch.add", WatchAddPayloadSchema),
  message("watch.remove", v.strictObject({ variantId: VariantIdSchema })),
  message("watch.get", v.strictObject({ variantId: VariantIdSchema })),
  message("watch.list", empty),
]);
export type ExtensionMessage = v.InferOutput<typeof ExtensionMessageSchema>;
export type MessageType = ExtensionMessage["type"];
export type MessageOf<T extends MessageType> = Extract<ExtensionMessage, { type: T }>;

// --- Respuestas ---

export const HistoryGetResponseSchema = v.variant("ok", [
  v.strictObject({ ok: v.literal(true), history: HistoryResponseSchema }),
  v.strictObject({ ok: v.literal(false), error: v.literal("unavailable") }),
]);
export type HistoryGetResponse = v.InferOutput<typeof HistoryGetResponseSchema>;

export const ObservationSubmitResultSchema = v.picklist([
  "sent",
  "duplicate",
  "skipped_disabled",
  "skipped_notice_pending",
  "rate_limited",
  "failed",
]);
export type ObservationSubmitResult = v.InferOutput<typeof ObservationSubmitResultSchema>;

export type ExtractionFailedResult = "sent" | "throttled" | "skipped";

export type WatchAddResponse = { ok: true } | { ok: false; error: "limit_reached" };

/** Respuesta de cada tipo de mensaje; el enrutador y los clientes comparten esta tabla. */
export interface MessageResponses {
  "history.get": HistoryGetResponse;
  "observation.submit": { result: ObservationSubmitResult };
  "extraction.failed": { result: ExtractionFailedResult };
  "settings.get": PublicSettings;
  "settings.setContribution": { ok: true };
  "notice.markShown": { ok: true };
  "watch.add": WatchAddResponse;
  "watch.remove": { ok: true };
  "watch.get": Watch | null;
  "watch.list": Watch[];
}
