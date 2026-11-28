import * as v from "valibot";

// Esquemas de la API HTTP v1 (fuente de verdad de contracts/api.md). Todos los objetos son
// cerrados (`strictObject`): una clave no declarada invalida la petición (R9).

/** Moneda de cada sitio soportado. v1 solo soporta México. */
export const SITE_CURRENCY = { MLM: "MXN" } as const;
export type SiteId = keyof typeof SITE_CURRENCY;

export const SiteIdSchema = v.picklist(["MLM"]);
export const ProductKindSchema = v.picklist(["catalog", "item", "user_product"]);
export type ProductKind = v.InferOutput<typeof ProductKindSchema>;

const ML_ID_PATTERN = /^ML[A-Z]U?\d+$/;
export const MlIdSchema = v.pipe(v.string(), v.regex(ML_ID_PATTERN));

const epochMs = v.pipe(v.number(), v.integer(), v.minValue(0));
const positiveInt = v.pipe(v.number(), v.integer(), v.minValue(1));
const shortText = (max: number) => v.pipe(v.string(), v.minLength(1), v.maxLength(max));

export const MoneySchema = v.strictObject({
  minor: positiveInt,
  currency: v.pipe(v.string(), v.regex(/^[A-Z]{3}$/)),
});

export const VariantIdSchema = shortText(200);
export const DaySchema = v.pipe(v.string(), v.isoDate());

export const SupportSchema = v.picklist(["unconfirmed", "corroborated", "verified"]);
export type Support = v.InferOutput<typeof SupportSchema>;

export const AvailabilitySchema = v.picklist(["in_stock", "unknown"]);

export const ExtractionFailureReasonSchema = v.picklist([
  "not_product_page",
  "product_id_unresolved",
  "variant_ambiguous",
  "price_missing",
  "price_sources_disagree",
  "currency_mismatch",
  "out_of_stock",
  "parse_error",
]);
export type ExtractionFailureReason = v.InferOutput<typeof ExtractionFailureReasonSchema>;

export const ProductRefSchema = v.strictObject({
  siteId: SiteIdSchema,
  kind: ProductKindSchema,
  mlId: MlIdSchema,
  linkedItemId: v.nullable(MlIdSchema),
  linkedCatalogId: v.nullable(MlIdSchema),
});
export type ProductRef = v.InferOutput<typeof ProductRefSchema>;

export const VariantRefSchema = v.strictObject({
  key: shortText(64),
  attributes: v.nullable(
    v.pipe(
      v.record(shortText(100), shortText(200)),
      v.check((r) => Object.keys(r).length <= 20),
    ),
  ),
});

export const ObservationContextSchema = v.strictObject({
  title: shortText(300),
  sellerId: v.nullable(shortText(50)),
  advertisedPrevious: v.nullable(MoneySchema),
  discountLabel: v.nullable(shortText(50)),
  availability: AvailabilitySchema,
});

export const ObservationRequestSchema = v.pipe(
  v.strictObject({
    installationId: v.pipe(v.string(), v.uuid()),
    clientObservedAt: epochMs,
    product: ProductRefSchema,
    variant: VariantRefSchema,
    price: MoneySchema,
    context: ObservationContextSchema,
    parserVersion: shortText(20),
    extensionVersion: shortText(20),
  }),
  v.check(
    (o) => o.price.currency === SITE_CURRENCY[o.product.siteId],
    "price.currency debe ser la moneda del sitio",
  ),
  v.check((o) => {
    const previous = o.context.advertisedPrevious;
    return (
      previous === null ||
      (previous.currency === o.price.currency && previous.minor > o.price.minor)
    );
  }, "context.advertisedPrevious debe ser mayor que price y de la misma moneda"),
);
export type ObservationRequest = v.InferOutput<typeof ObservationRequestSchema>;

export const ObservationResponseSchema = v.variant("result", [
  v.strictObject({ result: v.literal("accepted"), observationId: shortText(40) }),
  v.strictObject({ result: v.literal("duplicate") }),
]);
export type ObservationResponse = v.InferOutput<typeof ObservationResponseSchema>;

export const HistoryQuerySchema = v.strictObject({
  siteId: SiteIdSchema,
  kind: ProductKindSchema,
  mlId: MlIdSchema,
  variantKey: shortText(64),
});
export type HistoryQuery = v.InferOutput<typeof HistoryQuerySchema>;

export const HistoryPointSchema = v.strictObject({
  day: DaySchema,
  price: MoneySchema,
  support: SupportSchema,
  independentInstallations: v.pipe(v.number(), v.integer(), v.minValue(0)),
  firstSeenAt: epochMs,
  lastSeenAt: epochMs,
});
export type HistoryPoint = v.InferOutput<typeof HistoryPointSchema>;

export const PriceLevelSchema = v.strictObject({
  price: MoneySchema,
  support: SupportSchema,
  independentInstallations: v.pipe(v.number(), v.integer(), v.minValue(0)),
  distinctDays: positiveInt,
  lastSeenAt: epochMs,
});
export type PriceLevel = v.InferOutput<typeof PriceLevelSchema>;

const PriceAtSchema = v.strictObject({ price: MoneySchema, at: epochMs });

export const HistoryResponseSchema = v.strictObject({
  variantId: VariantIdSchema,
  currency: v.pipe(v.string(), v.regex(/^[A-Z]{3}$/)),
  firstObservedAt: v.nullable(epochMs),
  points: v.array(HistoryPointSchema),
  levels90d: v.array(PriceLevelSchema),
  lastCorroborated: v.nullable(PriceAtSchema),
  generatedAt: epochMs,
});
export type HistoryResponse = v.InferOutput<typeof HistoryResponseSchema>;

export const MAX_LATEST_BATCH = 50;

export const LatestRequestSchema = v.strictObject({
  variantIds: v.pipe(v.array(VariantIdSchema), v.minLength(1), v.maxLength(MAX_LATEST_BATCH)),
});
export type LatestRequest = v.InferOutput<typeof LatestRequestSchema>;

export const LatestVariantSchema = v.strictObject({
  variantId: VariantIdSchema,
  latest: v.nullable(
    v.strictObject({
      price: MoneySchema,
      at: epochMs,
      support: v.picklist(["corroborated", "verified"]),
    }),
  ),
  previous: v.nullable(PriceAtSchema),
});
export type LatestVariant = v.InferOutput<typeof LatestVariantSchema>;

export const LatestResponseSchema = v.strictObject({ variants: v.array(LatestVariantSchema) });
export type LatestResponse = v.InferOutput<typeof LatestResponseSchema>;

export const PageKindSchema = v.picklist(["catalog", "item", "user_product", "unknown"]);

export const ExtractionFailureRequestSchema = v.strictObject({
  siteId: SiteIdSchema,
  pageKind: PageKindSchema,
  reason: ExtractionFailureReasonSchema,
  parserVersion: shortText(20),
  extensionVersion: shortText(20),
});
export type ExtractionFailureRequest = v.InferOutput<typeof ExtractionFailureRequestSchema>;

export const ErrorResponseSchema = v.strictObject({
  error: v.strictObject({ code: shortText(50), message: v.string() }),
});

// --- Administración ---

export const ExcludeInstallationRequestSchema = v.strictObject({ reason: shortText(500) });
export const RestoreInstallationRequestSchema = v.strictObject({});

export const VerificationRequestSchema = v.strictObject({
  variantId: VariantIdSchema,
  price: MoneySchema,
  checkedAt: epochMs,
  result: v.picklist(["confirmed", "contradicted"]),
  note: v.nullable(v.pipe(v.string(), v.maxLength(1000))),
});
export type VerificationRequest = v.InferOutput<typeof VerificationRequestSchema>;
