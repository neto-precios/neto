// Lectura del JSON-LD `Product` con lista blanca de campos (R9): nunca se lee
// `offers.shippingDetails`, que contiene la región y el CP del visitante.

export type Availability = "in_stock" | "out_of_stock" | "unknown";

export interface JsonLdProduct {
  id: string | null;
  name: string | null;
  price: number | string | null;
  currency: string | null;
  availability: Availability;
}

const OUT_OF_STOCK = new Set(["OutOfStock", "SoldOut", "Discontinued"]);

function availabilityOf(value: unknown): Availability {
  if (typeof value !== "string") return "unknown";
  const name = value.split("/").pop() ?? "";
  if (name === "InStock") return "in_stock";
  return OUT_OF_STOCK.has(name) ? "out_of_stock" : "unknown";
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

/** Devuelve el primer `Product` del JSON-LD o `null`. Un JSON mal formado lanza (→ parse_error). */
export function readJsonLdProduct(doc: Document): JsonLdProduct | null {
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    const data: unknown = JSON.parse(script.textContent ?? "");
    if (
      typeof data !== "object" ||
      data === null ||
      (data as { "@type"?: unknown })["@type"] !== "Product"
    )
      continue;
    const product = data as Record<string, unknown>;
    const offers = (
      typeof product.offers === "object" && product.offers !== null ? product.offers : {}
    ) as Record<string, unknown>;
    const price =
      typeof offers.price === "number" || typeof offers.price === "string" ? offers.price : null;
    return {
      id: text(product.sku) ?? text(product.productID),
      name: text(product.name),
      price,
      currency: text(offers.priceCurrency),
      availability: availabilityOf(offers.availability),
    };
  }
  return null;
}
