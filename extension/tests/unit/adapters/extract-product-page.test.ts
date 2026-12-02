import { describe, expect, it } from "vitest";
import { extractProductPage } from "../../../src/adapters/mercadolibre/extract-product-page.ts";
import { loadFixtures, parseHtml } from "../../support/fixtures.ts";

const fixtures = loadFixtures();

describe("extractProductPage (fixtures)", () => {
  it.each(fixtures.map((f) => [f.name, f] as const))("%s", (_, fixture) => {
    const doc = parseHtml(fixture.html);
    const before = doc.documentElement.outerHTML;
    const result = extractProductPage(doc, new URL(fixture.meta.url));

    expect(result).toEqual(fixture.meta.expected);
    // Contrato: la función no modifica el documento.
    expect(doc.documentElement.outerHTML).toBe(before);
    if (result.ok) {
      expect(result.price.minor).toBeGreaterThan(0);
      expect(result.sourcesAgreeing.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("cubre todos los casos obligatorios del contrato", () => {
    const names = fixtures.map((f) => f.name.slice("2026-11-28-".length));
    expect(names).toEqual(
      expect.arrayContaining([
        "catalog-variant-a",
        "catalog-variant-b",
        "item-variant-a",
        "item-variant-b",
        "item-no-variants",
        "user-product",
        "catalog-discount",
        "out-of-stock",
        "no-embedded-state",
        "price-sources-disagree",
        "mla-catalog",
      ]),
    );
  });
});

describe("extractProductPage (casos límite)", () => {
  const productUrl = new URL("https://www.mercadolibre.com.mx/x/p/MLM1");

  it("una URL que no es de producto devuelve not_product_page sin leer el documento", () => {
    const result = extractProductPage(
      parseHtml("<html></html>"),
      new URL("https://www.mercadolibre.com.mx/ofertas"),
    );
    expect(result).toEqual({ ok: false, reason: "not_product_page", pageKind: null });
  });

  it("sin ninguna fuente de precio devuelve price_missing", () => {
    const doc = parseHtml(
      '<script type="application/ld+json">{"@type":"Product","sku":"MLM1"}</script><h1 class="ui-pdp-title">X</h1>',
    );
    expect(extractProductPage(doc, productUrl)).toEqual({
      ok: false,
      reason: "price_missing",
      pageKind: "catalog",
    });
  });

  it("con una sola fuente de precio devuelve price_missing (nunca un precio incierto)", () => {
    const doc = parseHtml(
      '<script type="application/ld+json">{"@type":"Product","sku":"MLM1","offers":{"price":10,"priceCurrency":"MXN"}}</script><h1 class="ui-pdp-title">X</h1>',
    );
    expect(extractProductPage(doc, productUrl)).toMatchObject({
      ok: false,
      reason: "price_missing",
    });
  });

  it("un JSON-LD roto se reporta como parse_error y no se propaga", () => {
    const doc = parseHtml(
      '<script type="application/ld+json">{roto</script><h1 class="ui-pdp-title">X</h1>',
    );
    expect(extractProductPage(doc, productUrl)).toEqual({
      ok: false,
      reason: "parse_error",
      pageKind: "catalog",
    });
  });

  it("un ID de la página distinto al de la URL es variant_ambiguous", () => {
    const doc = parseHtml(
      '<script type="application/ld+json">{"@type":"Product","sku":"MLM2","offers":{"price":10,"priceCurrency":"MXN"}}</script>' +
        '<h1 class="ui-pdp-title">X</h1><div class="ui-pdp-price__second-line"><meta itemprop="price" content="10"></div>',
    );
    expect(extractProductPage(doc, productUrl)).toMatchObject({
      ok: false,
      reason: "variant_ambiguous",
    });
  });

  it("una moneda distinta a la del sitio es currency_mismatch", () => {
    const doc = parseHtml(
      '<script type="application/ld+json">{"@type":"Product","sku":"MLM1","offers":{"price":10,"priceCurrency":"USD"}}</script>' +
        '<h1 class="ui-pdp-title">X</h1><div class="ui-pdp-price__second-line"><meta itemprop="price" content="10"></div>',
    );
    expect(extractProductPage(doc, productUrl)).toMatchObject({
      ok: false,
      reason: "currency_mismatch",
    });
  });
});
