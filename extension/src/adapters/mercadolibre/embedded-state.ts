// Lectura del estado embebido `script#__NORDIC_RENDERING_CTX__` (docs/investigacion.md §3.5).
// El script es JavaScript (`_n.ctx.r={…};…`), no JSON: se extrae el primer objeto literal.
// Solo se leen IDs, precio, moneda, vendedor, selección de variante y estado (R6, R9); nunca
// `loyalty_level`, datos del usuario ni del envío.

const PREFIX = "_n.ctx.r=";

export interface SelectedPicker {
  label: string;
  value: string;
}

export interface EmbeddedState {
  pageId: string | null;
  catalogProductId: string | null;
  parentProductId: string | null;
  itemId: string | null;
  userProductId: string | null;
  variationId: string | null;
  price: number | null;
  originalPrice: number | null;
  currency: string | null;
  sellerId: string | null;
  itemStatus: string | null;
  pickers: SelectedPicker[];
}

/** Extrae el objeto de `_n.ctx.r=` respetando cadenas JSON. Lanza si no es válido. */
export function readEmbeddedObject(scriptText: string): unknown {
  const start = scriptText.indexOf(PREFIX);
  if (start < 0) throw new Error("El estado embebido no empieza con _n.ctx.r=");
  const json = scriptText.slice(start + PREFIX.length);
  return JSON.parse(json.slice(0, matchingBraceEnd(json)));
}

/** Índice justo después del `"` que cierra la cadena que empieza en `start`. */
function stringEnd(text: string, start: number): number {
  let i = start + 1;
  while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
  return i + 1;
}

function matchingBraceEnd(text: string): number {
  let depth = 0;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"') {
      i = stringEnd(text, i);
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return i + 1;
    i++;
  }
  throw new Error("Objeto del estado embebido sin cerrar");
}

type Json = Record<string, unknown>;

function at(value: unknown, ...path: string[]): unknown {
  let current = value;
  for (const key of path) {
    if (typeof current !== "object" || current === null) return undefined;
    current = (current as Json)[key];
  }
  return current;
}

// ML usa "not_apply", "none" o "" cuando un ID no aplica.
const PLACEHOLDERS = new Set(["", "not_apply", "none", "null"]);

function id(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return typeof value === "string" && !PLACEHOLDERS.has(value) ? value : null;
}

const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const str = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

function readPickers(components: unknown): SelectedPicker[] {
  const pickers =
    at(components, "outside_variations", "pickers") ?? at(components, "variations", "pickers");
  if (!Array.isArray(pickers)) return [];
  return pickers.flatMap((picker) => {
    const label = str(at(picker, "label", "text"));
    const value = str(at(picker, "selected_option", "text"));
    return label && value ? [{ label, value }] : [];
  });
}

/** Devuelve `null` si la página no tiene estado embebido; lanza si está corrupto. */
export function readEmbeddedState(doc: Document): EmbeddedState | null {
  const script = doc.getElementById("__NORDIC_RENDERING_CTX__");
  if (!script) return null;
  const state = at(
    readEmbeddedObject(script.textContent ?? ""),
    "appProps",
    "pageProps",
    "initialState",
  );
  const components = at(state, "components");
  const event = at(components, "track", "melidata_event", "event_data");
  const price = at(components, "price", "price");
  return {
    pageId: id(at(state, "id")),
    catalogProductId: id(at(event, "catalog_product_id")) ?? id(at(state, "history", "product_id")),
    parentProductId:
      id(at(state, "history", "parent_product_id")) ?? id(at(event, "parent_product_id")),
    itemId: id(at(event, "item_id")),
    userProductId: id(at(event, "user_product_id")),
    variationId: id(at(event, "variation_id")),
    price: num(at(price, "value")) ?? num(at(event, "price")),
    originalPrice: num(at(price, "original_value")) ?? num(at(event, "original_price")),
    currency: str(at(price, "currency_id")) ?? str(at(event, "currency_id")),
    sellerId: id(at(event, "seller_id")),
    itemStatus: str(at(event, "item_status")),
    pickers: readPickers(components),
  };
}
