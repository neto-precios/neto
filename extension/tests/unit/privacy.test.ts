import { describe, expect, it } from "vitest";
import { extractProductPage } from "../../src/adapters/mercadolibre/extract-product-page.ts";
import { buildObservationRequest } from "../../src/background/observations.ts";
import { loadFixtures, parseHtml } from "../support/fixtures.ts";

// FR-007 / SC-003: la petición que sale de la extensión solo contiene campos de la lista blanca.
const ALLOWED_PATHS = new Set([
  "installationId",
  "clientObservedAt",
  "product.siteId",
  "product.kind",
  "product.mlId",
  "product.linkedItemId",
  "product.linkedCatalogId",
  "variant.key",
  "variant.attributes", // null
  "variant.attributes.*",
  "price.minor",
  "price.currency",
  "context.title",
  "context.sellerId",
  "context.advertisedPrevious", // null
  "context.advertisedPrevious.minor",
  "context.advertisedPrevious.currency",
  "context.discountLabel",
  "context.availability",
  "parserVersion",
  "extensionVersion",
]);

function leafPaths(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) => {
    const path =
      prefix === "variant.attributes" ? `${prefix}.*` : prefix ? `${prefix}.${key}` : key;
    return leafPaths(child, path);
  });
}

const PERSONAL = [
  /\bC\.?P\.?\s*\d{5}\b/i,
  /\b\d{5}\b(?=.*(?:zip|postal))/i,
  /loyalty/i,
  /region|estado de|jalisco|cdmx/i,
  /@/,
];

const okFixtures = loadFixtures().filter((f) => f.meta.expected.ok);

describe("privacidad de las observaciones", () => {
  it("hay fixtures con extracción correcta", () => {
    expect(okFixtures.length).toBeGreaterThan(5);
  });

  it.each(okFixtures.map((f) => [f.name, f] as const))(
    "%s solo produce campos de la lista blanca",
    (_, fixture) => {
      const extraction = extractProductPage(parseHtml(fixture.html), new URL(fixture.meta.url));
      if (!extraction.ok) throw new Error("se esperaba extracción correcta");
      const request = buildObservationRequest(
        extraction,
        "7d3c2b1a-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
        1,
        "0.1.0",
      );
      for (const path of leafPaths(request)) expect(ALLOWED_PATHS).toContain(path);
      const serialized = JSON.stringify(request);
      for (const pattern of PERSONAL) expect(serialized).not.toMatch(pattern);
    },
  );

  it("una clave extra en la extracción hace fallar la construcción (esquema cerrado)", () => {
    const fixture = okFixtures[0];
    if (!fixture) throw new Error("sin fixtures");
    const extraction = extractProductPage(parseHtml(fixture.html), new URL(fixture.meta.url));
    if (!extraction.ok) throw new Error("se esperaba extracción correcta");
    const tainted = { ...extraction, context: { ...extraction.context, zip: "44100" } };
    expect(() =>
      buildObservationRequest(tainted, "7d3c2b1a-4e5f-4a6b-8c7d-9e0f1a2b3c4d", 1, "0.1.0"),
    ).toThrow();
  });
});
