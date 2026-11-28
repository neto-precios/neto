import { describe, expect, it } from "vitest";
import { parseProductUrl } from "../../../src/adapters/mercadolibre/url.ts";

const parse = (href: string) => parseProductUrl(new URL(href));

describe("parseProductUrl", () => {
  it.each([
    ["https://www.mercadolibre.com.mx/celular-x-128-gb/p/MLM123456", "catalog", "MLM123456"],
    [
      "https://www.mercadolibre.com.mx/p/MLM123456?pdp_filters=item_id:MLM987654321",
      "catalog",
      "MLM123456",
    ],
    ["https://www.mercadolibre.com.mx/celular/p/MLM123456#reviews", "catalog", "MLM123456"],
    [
      "https://articulo.mercadolibre.com.mx/MLM-1234567890-playera-azul-_JM",
      "item",
      "MLM1234567890",
    ],
    [
      "https://articulo.mercadolibre.com.mx/MLM-1234567890-playera-azul-_JM#position=1",
      "item",
      "MLM1234567890",
    ],
    [
      "https://www.mercadolibre.com.mx/playera-algodon/up/MLMU3456789012",
      "user_product",
      "MLMU3456789012",
    ],
  ])("%s → %s %s", (href, kind, mlId) => {
    expect(parse(href)).toEqual({ ok: true, siteId: "MLM", supported: true, kind, mlId });
  });

  it.each([
    "https://www.mercadolibre.com.mx/",
    "https://www.mercadolibre.com.mx/ofertas",
    "https://listado.mercadolibre.com.mx/audifonos",
    "https://www.mercadolibre.com.mx/p/categoria",
    "https://articulo.mercadolibre.com.mx/noticias",
    "https://example.com/p/MLM123456",
  ])("%s no es página de producto", (href) => {
    expect(parse(href)).toEqual({ ok: false, reason: "not_product_page" });
  });

  it("reconoce un sitio de otro país como no soportado", () => {
    expect(parse("https://www.mercadolibre.com.ar/celular/p/MLA123456")).toEqual({
      ok: true,
      siteId: "MLA",
      supported: false,
      kind: "catalog",
      mlId: "MLA123456",
    });
    expect(parse("https://articulo.mercadolibre.com.ar/MLA-998877-x-_JM")).toMatchObject({
      siteId: "MLA",
      kind: "item",
      mlId: "MLA998877",
    });
  });

  it("no acepta un ID de otro sitio en un dominio de México", () => {
    expect(parse("https://www.mercadolibre.com.mx/p/MLA123456")).toEqual({
      ok: false,
      reason: "not_product_page",
    });
  });
});
