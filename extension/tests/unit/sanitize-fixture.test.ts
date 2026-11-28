import { describe, expect, it } from "vitest";
import {
  pick,
  readEmbeddedObject,
  sanitizeCapture,
  sanitizeUrl,
} from "../../scripts/sanitize-fixture.ts";

describe("sanitize-fixture", () => {
  it("lee el objeto de _n.ctx.r aunque le sigan más sentencias y haya llaves en cadenas", () => {
    const text = '_n.ctx.r={"a":{"b":"}{\\""},"c":[1]};_n.ctx.other=new Set([]);';
    expect(readEmbeddedObject(text)).toEqual({ a: { b: '}{"' }, c: [1] });
  });

  it("conserva solo las ramas de la lista blanca", () => {
    const value = { keep: { x: 1, secret: 2 }, list: [{ id: "a", zip: "01000" }], drop: "y" };
    expect(pick(value, { keep: { x: true }, list: { "[]": { id: true } } })).toEqual({
      keep: { x: 1 },
      list: [{ id: "a" }],
    });
  });

  it("descarta objetos donde se esperaba un escalar", () => {
    expect(pick({ a: { nested: 1 } }, { a: true })).toEqual({});
  });

  it("deja en la URL solo el parámetro attributes", () => {
    expect(
      sanitizeUrl("https://www.mercadolibre.com.mx/x/p/MLM1?pdp_filters=a&tracking_id=b#c"),
    ).toBe("https://www.mercadolibre.com.mx/x/p/MLM1");
    expect(
      sanitizeUrl(
        "https://articulo.mercadolibre.com.mx/MLM-1-x-_JM?attributes=COLOR%3AQQ%3D%3D&quantity=1",
      ),
    ).toBe("https://articulo.mercadolibre.com.mx/MLM-1-x-_JM?attributes=COLOR%3AQQ%3D%3D");
  });

  it("elimina datos personales de una captura", () => {
    const capture = `<!doctype html><html><head><title>(3) Producto | MercadoLibre</title>
<script type="application/ld+json">{"@type":"Product","sku":"MLM1","offers":{"price":10,"priceCurrency":"MXN","shippingDetails":{"postalCode":"01000"}},"review":[{"author":"Ana"}]}</script>
<script id="__NORDIC_RENDERING_CTX__">_n.ctx.r={"appProps":{"pageProps":{"cpCookie":"01000","initialState":{"id":"MLM1","csrfToken":"t","components":{"track":{"melidata_event":{"event_data":{"price":10,"loyalty_level":3}}}}}}}};</script>
</head><body><header>Enviar a Ana CP 01000</header><h1 class="ui-pdp-title" data-x="1">Producto</h1>
<div class="ui-pdp-price__main-container"><form><input type="hidden" name="csrf" value="t"></form><meta itemprop="price" content="10"><svg></svg></div></body></html>
<!-- neto-capture {"url":"https://www.mercadolibre.com.mx/x/p/MLM1?tracking_id=z","capturedAt":"2026-11-28T00:00:00.000Z"} -->`;
    const { html, meta } = sanitizeCapture(capture);
    expect(meta).toEqual({
      url: "https://www.mercadolibre.com.mx/x/p/MLM1",
      capturedAt: "2026-11-28T00:00:00.000Z",
    });
    expect(html).toContain("<title>Producto | MercadoLibre</title>");
    expect(html).toContain('<meta itemprop="price" content="10">');
    expect(html).toContain('"event_data":{"price":10}');
    for (const leaked of [
      "01000",
      "Ana",
      "csrf",
      "loyalty",
      "shippingDetails",
      "review",
      "data-x",
      "<svg",
      "<form",
    ]) {
      expect(html).not.toContain(leaked);
    }
  });

  it("rechaza una captura sin metadatos", () => {
    expect(() => sanitizeCapture("<html></html>")).toThrow(/neto-capture/);
  });
});
