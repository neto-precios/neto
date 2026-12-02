import * as v from "valibot";
import { describe, expect, it } from "vitest";
import { ExtensionMessageSchema, PageExtractionSchema } from "../../src/contracts/messages.ts";

const product = {
  siteId: "MLM",
  kind: "catalog",
  mlId: "MLM123456",
  linkedItemId: "MLM987654321",
  linkedCatalogId: null,
};

const okExtraction = {
  ok: true,
  product,
  variant: { key: "MLM123457", attributes: { Color: "Azul" } },
  price: { minor: 459900, currency: "MXN" },
  context: {
    title: "Celular X 128 GB Azul",
    sellerId: "123456",
    advertisedPrevious: null,
    discountLabel: null,
    availability: "in_stock",
  },
  sourcesAgreeing: ["json_ld", "dom"],
};

const validMessages: Record<string, unknown> = {
  "history.get": { product, variantKey: "MLM123457" },
  "observation.submit": okExtraction,
  "extraction.failed": { reason: "price_missing", pageKind: "item" },
  "settings.get": {},
  "settings.setContribution": { enabled: false },
  "notice.markShown": {},
  "watch.add": {
    variantId: "MLM:catalog:MLM123456:MLM123457",
    productUrl: "https://www.mercadolibre.com.mx/p/MLM123456",
    title: "Celular X",
    attributesLabel: "Azul",
    currency: "MXN",
    targetPriceMinor: 400000,
  },
  "watch.remove": { variantId: "MLM:catalog:MLM123456:MLM123457" },
  "watch.get": { variantId: "MLM:catalog:MLM123456:MLM123457" },
};

describe("ExtensionMessageSchema", () => {
  it.each(Object.entries(validMessages))("acepta %s con su carga", (type, payload) => {
    expect(v.safeParse(ExtensionMessageSchema, { type, payload }).success).toBe(true);
  });

  it.each(Object.entries(validMessages))(
    "rechaza %s con installationId en la carga",
    (type, payload) => {
      const tainted = { type, payload: { ...(payload as object), installationId: "x" } };
      expect(v.safeParse(ExtensionMessageSchema, tainted).success).toBe(false);
    },
  );

  it("rechaza tipos desconocidos", () => {
    expect(v.safeParse(ExtensionMessageSchema, { type: "nope", payload: {} }).success).toBe(false);
  });

  it("rechaza observation.submit con una extracción fallida", () => {
    const failed = { ok: false, reason: "price_missing", pageKind: "item" };
    const message = { type: "observation.submit", payload: failed };
    expect(v.safeParse(ExtensionMessageSchema, message).success).toBe(false);
  });
});

describe("PageExtractionSchema", () => {
  it("exige al menos dos fuentes coincidentes", () => {
    expect(v.safeParse(PageExtractionSchema, okExtraction).success).toBe(true);
    const single = { ...okExtraction, sourcesAgreeing: ["dom"] };
    expect(v.safeParse(PageExtractionSchema, single).success).toBe(false);
  });

  it("acepta fallos con motivo enumerado", () => {
    expect(
      v.safeParse(PageExtractionSchema, { ok: false, reason: "parse_error", pageKind: null })
        .success,
    ).toBe(true);
    expect(
      v.safeParse(PageExtractionSchema, { ok: false, reason: "boom", pageKind: null }).success,
    ).toBe(false);
  });
});
