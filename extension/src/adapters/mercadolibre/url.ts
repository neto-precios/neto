import type { ProductKind } from "@neto/shared";

export type ParsedProductUrl =
  | { ok: true; siteId: string; supported: boolean; kind: ProductKind; mlId: string }
  | { ok: false; reason: "not_product_page" };

// Dominio → sitio de ML. Solo México está soportado en v1; Argentina se reconoce para poder
// rechazarlo con un motivo explícito (fixture MLA).
const SITES: Record<string, { siteId: string; supported: boolean }> = {
  "mercadolibre.com.mx": { siteId: "MLM", supported: true },
  "mercadolibre.com.ar": { siteId: "MLA", supported: false },
};

const NOT_PRODUCT = { ok: false, reason: "not_product_page" } as const;

function siteOf(
  hostname: string,
): { siteId: string; supported: boolean; host: "www" | "articulo" } | null {
  const [sub, ...rest] = hostname.split(".");
  const site = SITES[rest.join(".")];
  if (!site || (sub !== "www" && sub !== "articulo")) return null;
  return { ...site, host: sub };
}

/**
 * Tipo e ID de producto a partir de la URL (docs/investigacion.md §3.5):
 * `/p/MLM<n>` catálogo, `/up/MLMU<n>` user product y `articulo…/MLM-<n>-…` publicación.
 */
export function parseProductUrl(url: URL): ParsedProductUrl {
  const site = siteOf(url.hostname);
  if (!site) return NOT_PRODUCT;
  const { siteId, supported } = site;
  if (site.host === "articulo") {
    const item = new RegExp(`^/${siteId}-(\\d+)(?:-|$)`).exec(url.pathname);
    return item
      ? { ok: true, siteId, supported, kind: "item", mlId: `${siteId}${item[1]}` }
      : NOT_PRODUCT;
  }
  const catalog = new RegExp(`/p/(${siteId}\\d+)/?$`).exec(url.pathname);
  if (catalog?.[1]) return { ok: true, siteId, supported, kind: "catalog", mlId: catalog[1] };
  const userProduct = new RegExp(`/up/(${siteId}U\\d+)/?$`).exec(url.pathname);
  if (userProduct?.[1])
    return { ok: true, siteId, supported, kind: "user_product", mlId: userProduct[1] };
  return NOT_PRODUCT;
}
