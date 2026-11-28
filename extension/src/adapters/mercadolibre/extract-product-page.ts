import {
  type ExtractionFailureReason,
  type Money,
  type PageExtraction,
  type PageExtractionOk,
  type PriceSource,
  parsePriceText,
  SITE_CURRENCY,
  type SiteId,
} from "@neto/shared";
import { type DomProduct, readDomProduct } from "./dom-price.ts";
import { type EmbeddedState, readEmbeddedState } from "./embedded-state.ts";
import { type JsonLdProduct, readJsonLdProduct } from "./json-ld.ts";
import { type ParsedProductUrl, parseProductUrl } from "./url.ts";

/** Versión del adaptador: viaja con cada observación para poder aislar errores de un parser. */
export const PARSER_VERSION = "1.0.0";

const TITLE_MAX = 300;
const UNAVAILABLE_STATUSES = new Set(["paused", "closed", "inactive", "under_review"]);
// Valor de un selector sin elegir (p. ej. "Talla: Elige"): no es un atributo de la variante.
const UNSELECTED_PICKER = "Elige";

type ProductPage = Extract<ParsedProductUrl, { ok: true }>;
type Failure = Extract<PageExtraction, { ok: false }>;

interface Sources {
  jsonLd: JsonLdProduct | null;
  embedded: EmbeddedState | null;
  dom: DomProduct;
}

const fail = (reason: ExtractionFailureReason, pageKind: ProductPage["kind"] | null): Failure => ({
  ok: false,
  reason,
  pageKind,
});

/**
 * Única función pública del adaptador (contracts/page-extraction.md): pura y síncrona, no hace red
 * ni modifica el documento. Ante cualquier duda devuelve un motivo en lugar de un precio.
 */
export function extractProductPage(doc: Document, url: URL): PageExtraction {
  const page = parseProductUrl(url);
  if (!page.ok) return fail("not_product_page", null);
  try {
    return extractFromPage(doc, page);
  } catch {
    return fail("parse_error", page.kind);
  }
}

function extractFromPage(doc: Document, page: ProductPage): PageExtraction {
  if (!page.supported) return fail("currency_mismatch", page.kind);
  const sources: Sources = {
    jsonLd: readJsonLdProduct(doc),
    embedded: readEmbeddedState(doc),
    dom: readDomProduct(doc),
  };
  if (!variantIsConsistent(page, sources)) return fail("variant_ambiguous", page.kind);
  if (isUnavailable(sources)) return fail("out_of_stock", page.kind);
  const agreed = agreePrice(sources, SITE_CURRENCY[page.siteId as SiteId]);
  if ("reason" in agreed) return fail(agreed.reason, page.kind);
  const title = (sources.dom.title ?? sources.jsonLd?.name)?.slice(0, TITLE_MAX);
  if (!title) return fail("parse_error", page.kind);
  return {
    ok: true,
    ...identify(page, sources.embedded),
    price: agreed.price,
    context: {
      title,
      sellerId: sources.embedded?.sellerId ?? null,
      advertisedPrevious: advertisedPrevious(sources, agreed.price),
      discountLabel: sources.dom.discountLabel,
      availability: sources.jsonLd?.availability === "in_stock" ? "in_stock" : "unknown",
    },
    sourcesAgreeing: agreed.sources,
  };
}

/**
 * La variante solo es cierta si todas las fuentes hablan del mismo producto y de la misma
 * selección. Tras un cambio de variante sin recarga, ML actualiza la URL y el DOM pero no el
 * JSON-LD ni el estado embebido (comprobado al capturar fixtures, R7).
 */
function variantIsConsistent(page: ProductPage, { jsonLd, embedded, dom }: Sources): boolean {
  const embeddedId = {
    catalog: embedded?.catalogProductId,
    item: embedded?.itemId,
    user_product: embedded?.userProductId,
  }[page.kind];
  const ids = [jsonLd?.id, embeddedId].filter((id): id is string => typeof id === "string");
  if (ids.some((id) => id !== page.mlId)) return false;
  if (!embedded) return true;
  const embeddedValues = embedded.pickers.map((picker) => picker.value);
  return embeddedValues.join("\u0000") === dom.selectedPickerValues.join("\u0000");
}

function isUnavailable({ jsonLd, embedded }: Sources): boolean {
  return (
    jsonLd?.availability === "out_of_stock" || UNAVAILABLE_STATUSES.has(embedded?.itemStatus ?? "")
  );
}

type Agreement = { price: Money; sources: PriceSource[] } | { reason: ExtractionFailureReason };

/** Precio cierto = ≥ 2 fuentes, todas iguales y en la moneda del sitio (R8). */
function agreePrice({ jsonLd, embedded, dom }: Sources, currency: string): Agreement {
  const declared = [jsonLd?.currency, embedded?.currency].filter(
    (c): c is string => typeof c === "string",
  );
  if (declared.some((c) => c !== currency)) return { reason: "currency_mismatch" };
  const candidates: Array<[PriceSource, Money | null]> = [
    ["json_ld", parsePriceText(jsonLd?.price ?? null, currency)],
    ["embedded_state", parsePriceText(embedded?.price ?? null, currency)],
    ["dom", parsePriceText(dom.price, currency)],
  ];
  const found = candidates.filter((entry): entry is [PriceSource, Money] => entry[1] !== null);
  if (found.length < 2) return { reason: "price_missing" };
  const [first] = found;
  if (!first || found.some(([, price]) => price.minor !== first[1].minor))
    return { reason: "price_sources_disagree" };
  return { price: first[1], sources: found.map(([source]) => source) };
}

/**
 * Identidad del producto y la variante (R6). En catálogo, cada combinación de atributos es un
 * producto hijo con su propio `/p/MLM…`: el producto es el padre y la variante el hijo.
 */
function identify(
  page: ProductPage,
  embedded: EmbeddedState | null,
): Pick<PageExtractionOk, "product" | "variant"> {
  const parent = embedded?.parentProductId ?? null;
  const isCatalogChild = page.kind === "catalog" && parent !== null && parent !== page.mlId;
  const key =
    page.kind === "catalog"
      ? isCatalogChild
        ? page.mlId
        : "default"
      : (embedded?.variationId ?? "default");
  return {
    product: {
      siteId: "MLM",
      kind: page.kind,
      mlId: isCatalogChild && parent ? parent : page.mlId,
      linkedItemId: page.kind === "item" ? null : (embedded?.itemId ?? null),
      linkedCatalogId: page.kind === "item" ? (embedded?.catalogProductId ?? null) : null,
    },
    variant: { key, attributes: attributesOf(embedded) },
  };
}

function attributesOf(embedded: EmbeddedState | null): Record<string, string> | null {
  const selected = (embedded?.pickers ?? []).filter((picker) => picker.value !== UNSELECTED_PICKER);
  if (selected.length === 0) return null;
  return Object.fromEntries(
    selected.map((picker) => [picker.label.replace(/:\s*$/, ""), picker.value]),
  );
}

function advertisedPrevious({ embedded, dom }: Sources, price: Money): Money | null {
  const previous =
    parsePriceText(embedded?.originalPrice ?? null, price.currency) ??
    parsePriceText(dom.originalPrice, price.currency);
  return previous && previous.minor > price.minor ? previous : null;
}
