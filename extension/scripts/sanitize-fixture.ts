// Convierte una página de producto de ML capturada con sesión iniciada en un fixture versionable.
// Las capturas contienen datos personales (nombre, correo, CP, dirección, user_id, loyalty_level,
// tokens), así que el saneado es por LISTA BLANCA (R9): solo sobrevive lo que lee el adaptador.
//
// Uso: tsx scripts/sanitize-fixture.ts <captura.html> <caso> [carpeta-salida]
// La captura termina con un comentario `<!-- neto-capture {"url","capturedAt"} -->`.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Window } from "happy-dom";
import { readEmbeddedObject } from "../src/adapters/mercadolibre/embedded-state.ts";

export { readEmbeddedObject };

const DEFAULT_OUT = path.resolve(import.meta.dirname, "../tests/fixtures/mercadolibre");

// Ramas del estado embebido que conserva el fixture. `true` = valor escalar tal cual.
type Pick = true | { [key: string]: Pick } | { "[]": Pick };
const EMBEDDED_PICK: Pick = {
  appProps: {
    pageProps: {
      initialState: {
        id: true,
        app: true,
        siteId: true,
        history: { id: true, product_id: true, parent_product_id: true },
        components: {
          track: {
            melidata_event: {
              event_data: {
                item_id: true,
                catalog_product_id: true,
                parent_product_id: true,
                user_product_id: true,
                variation_id: true,
                price: true,
                original_price: true,
                currency_id: true,
                seller_id: true,
                item_status: true,
                stock_type: true,
              },
            },
          },
          price: {
            price: { value: true, original_value: true, currency_id: true, type: true },
            discount_label: { value: true },
          },
          outside_variations: {
            state: true,
            pickers: { "[]": { id: true, label: { text: true }, selected_option: { text: true } } },
          },
          variations: {
            state: true,
            pickers: { "[]": { id: true, label: { text: true }, selected_option: { text: true } } },
          },
        },
      },
    },
  },
};

export function pick(value: unknown, spec: Pick): unknown {
  if (spec === true) return typeof value === "object" && value !== null ? undefined : value;
  if (Array.isArray(value)) {
    const itemSpec = (spec as { "[]"?: Pick })["[]"];
    return itemSpec ? value.map((item) => pick(item, itemSpec)) : undefined;
  }
  if (typeof value !== "object" || value === null) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, childSpec] of Object.entries(spec)) {
    if (key === "[]" || !(key in value)) continue;
    const child = pick((value as Record<string, unknown>)[key], childSpec as Pick);
    if (child !== undefined) out[key] = child;
  }
  return out;
}

const EMBEDDED_PREFIX = "_n.ctx.r=";

// JSON-LD: solo el Product sin envío (región y CP del visitante) ni reseñas (nombres de terceros).
const JSON_LD_PRODUCT_KEYS = ["@context", "@type", "name", "sku", "productID", "brand", "offers"];
const JSON_LD_OFFER_KEYS = ["@type", "price", "priceCurrency", "availability", "url"];

function sanitizeJsonLd(text: string): string | null {
  const data = JSON.parse(text) as Record<string, unknown>;
  if (data["@type"] !== "Product" && !("offers" in data)) return null;
  const product = Object.fromEntries(
    Object.entries(data).filter(([k]) => JSON_LD_PRODUCT_KEYS.includes(k)),
  );
  const offers = data.offers as Record<string, unknown> | undefined;
  if (offers)
    product.offers = Object.fromEntries(
      Object.entries(offers).filter(([k]) => JSON_LD_OFFER_KEYS.includes(k)),
    );
  return JSON.stringify(product);
}

// DOM: los bloques que lee el adaptador o junto a los que se monta el panel.
const DOM_BLOCKS = [
  "h1.ui-pdp-title",
  ".ui-pdp-outside_variations",
  ".ui-pdp-variations",
  ".ui-pdp-price__main-container",
  ".ui-pdp-stock-information",
  ".ui-pdp-buybox__quantity__available",
];
const KEPT_ATTRIBUTES = new Set([
  "class",
  "role",
  "itemprop",
  "itemscope",
  "itemtype",
  "content",
  "href",
  "aria-label",
  "aria-checked",
  "aria-hidden",
]);
const REMOVED_ELEMENTS =
  "svg, img, script, style, iframe, noscript, input, form, button[type=submit], link, picture, video";

function cleanElement(element: Element): void {
  for (const removed of element.querySelectorAll(REMOVED_ELEMENTS)) removed.remove();
  for (const node of [element, ...element.querySelectorAll("*")]) cleanAttributes(node);
}

function cleanAttributes(node: Element): void {
  for (const attribute of [...node.attributes]) {
    if (!KEPT_ATTRIBUTES.has(attribute.name)) node.removeAttribute(attribute.name);
    else if (attribute.name === "href")
      node.setAttribute("href", attribute.value.split(/[?#]/)[0] ?? "");
  }
}

interface CaptureMeta {
  url: string;
  capturedAt: string;
}

function readCaptureMeta(html: string): CaptureMeta {
  const match = /<!-- neto-capture (\{.*?\}) -->\s*$/.exec(html);
  if (!match?.[1]) throw new Error("La captura no tiene el comentario neto-capture");
  return JSON.parse(match[1]) as CaptureMeta;
}

/** Conserva en la URL solo el parámetro que identifica la variante en publicaciones. */
export function sanitizeUrl(raw: string): string {
  const url = new URL(raw);
  const attributes = url.searchParams.get("attributes");
  url.search = attributes ? `?attributes=${encodeURIComponent(attributes)}` : "";
  url.hash = "";
  return url.toString();
}

const escapeScript = (text: string) => text.replaceAll("</", "<\\/");

export function sanitizeCapture(html: string): { html: string; meta: CaptureMeta } {
  const meta = readCaptureMeta(html);
  const window = new Window({
    settings: {
      disableJavaScriptEvaluation: true,
      disableJavaScriptFileLoading: true,
      disableCSSFileLoading: true,
    },
  });
  const doc = new window.DOMParser().parseFromString(html, "text/html") as unknown as Document;

  const title = (doc.title || "").replace(/^\(\d+\)\s*/, "");
  const jsonLd = [...doc.querySelectorAll('script[type="application/ld+json"]')]
    .map((s) => sanitizeJsonLd(s.textContent ?? ""))
    .filter((s): s is string => s !== null);
  const embeddedScript = doc.getElementById("__NORDIC_RENDERING_CTX__");
  const embedded = embeddedScript
    ? pick(readEmbeddedObject(embeddedScript.textContent ?? ""), EMBEDDED_PICK)
    : null;

  const blocks = DOM_BLOCKS.flatMap((selector) => {
    const element = doc.querySelector(selector);
    if (!element) return [];
    cleanElement(element);
    // El panel se monta junto al contenedor de precio: se conserva un padre que lo envuelva.
    return selector === ".ui-pdp-price__main-container"
      ? [`<div class="ui-pdp-price">${element.outerHTML}</div>`]
      : [element.outerHTML];
  });
  window.close();

  const head = [
    '<meta charset="utf-8">',
    `<title>${title.replaceAll("<", "&lt;")}</title>`,
    ...jsonLd.map((json) => `<script type="application/ld+json">${escapeScript(json)}</script>`),
    embedded
      ? `<script id="__NORDIC_RENDERING_CTX__">${EMBEDDED_PREFIX}${escapeScript(JSON.stringify(embedded))};</script>`
      : "",
  ].filter(Boolean);
  const out = `<!doctype html>\n<html lang="es">\n<head>\n${head.join("\n")}\n</head>\n<body>\n<main class="ui-pdp-container">\n${blocks.join("\n")}\n</main>\n</body>\n</html>\n`;
  return { html: out, meta: { url: sanitizeUrl(meta.url), capturedAt: meta.capturedAt } };
}

async function main(): Promise<void> {
  const [input, caseName, outDir = DEFAULT_OUT] = process.argv.slice(2);
  if (!input || !caseName || !/^[a-z0-9-]+$/.test(caseName)) {
    throw new Error(
      "Uso: tsx scripts/sanitize-fixture.ts <captura.html> <caso-en-kebab-case> [salida]",
    );
  }
  const { html, meta } = sanitizeCapture(await readFile(input, "utf8"));
  const base = `${meta.capturedAt.slice(0, 10)}-${caseName}`;
  await writeFile(path.join(outDir, `${base}.html`), html);
  const metaFile = { url: meta.url, capturedAt: meta.capturedAt, source: "real", expected: null };
  await writeFile(path.join(outDir, `${base}.meta.json`), `${JSON.stringify(metaFile, null, 2)}\n`);
  console.info(`Fixture escrito: ${base}.html (${html.length} bytes). Completa "expected" a mano.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  await main();
}
