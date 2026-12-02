import * as v from "valibot";
import { describe, expect, it } from "vitest";
import {
  ExtractionFailureRequestSchema,
  HistoryQuerySchema,
  HistoryResponseSchema,
  LatestRequestSchema,
  LatestResponseSchema,
  ObservationRequestSchema,
  ObservationResponseSchema,
} from "../../src/contracts/api.ts";

const exampleObservation = {
  installationId: "7d3c2b1a-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
  clientObservedAt: 1795000000000,
  product: {
    siteId: "MLM",
    kind: "catalog",
    mlId: "MLM123456",
    linkedItemId: "MLM987654321",
    linkedCatalogId: null,
  },
  variant: { key: "MLM123457", attributes: { Color: "Azul" } },
  price: { minor: 459900, currency: "MXN" },
  context: {
    title: "Celular X 128 GB Azul",
    sellerId: "123456",
    advertisedPrevious: { minor: 639900, currency: "MXN" },
    discountLabel: "28% OFF",
    availability: "in_stock",
  },
  parserVersion: "1.0.0",
  extensionVersion: "0.1.0",
};

type Mutable = Record<string, unknown>;

function withChange(change: (copy: Mutable) => void): unknown {
  const copy = JSON.parse(JSON.stringify(exampleObservation)) as Mutable;
  change(copy);
  return copy;
}

const isValid = (schema: v.GenericSchema, value: unknown) => v.safeParse(schema, value).success;

describe("ObservationRequestSchema", () => {
  it("acepta la petición de ejemplo del contrato", () => {
    expect(isValid(ObservationRequestSchema, exampleObservation)).toBe(true);
  });

  it("rechaza claves no declaradas en cualquier nivel (objetos cerrados)", () => {
    expect(
      isValid(
        ObservationRequestSchema,
        withChange((c) => (c.zip = "01000")),
      ),
    ).toBe(false);
    expect(
      isValid(
        ObservationRequestSchema,
        withChange((c) => ((c.context as Mutable).region = "CDMX")),
      ),
    ).toBe(false);
  });

  it("rechaza un precio anterior que no es mayor que el actual", () => {
    const equal = withChange((c) => {
      (c.context as Mutable).advertisedPrevious = { minor: 459900, currency: "MXN" };
    });
    const lower = withChange((c) => {
      (c.context as Mutable).advertisedPrevious = { minor: 100, currency: "MXN" };
    });
    expect(isValid(ObservationRequestSchema, equal)).toBe(false);
    expect(isValid(ObservationRequestSchema, lower)).toBe(false);
  });

  it("acepta sin precio anterior", () => {
    const none = withChange((c) => ((c.context as Mutable).advertisedPrevious = null));
    expect(isValid(ObservationRequestSchema, none)).toBe(true);
  });

  it.each([
    ["vacío", ""],
    ["de más de 300 caracteres", "x".repeat(301)],
  ])("rechaza un título %s", (_, title) => {
    expect(
      isValid(
        ObservationRequestSchema,
        withChange((c) => ((c.context as Mutable).title = title)),
      ),
    ).toBe(false);
  });

  it("acepta un título de 300 caracteres", () => {
    const title = "x".repeat(300);
    expect(
      isValid(
        ObservationRequestSchema,
        withChange((c) => ((c.context as Mutable).title = title)),
      ),
    ).toBe(true);
  });

  it("rechaza moneda distinta a la del sitio", () => {
    const ars = withChange((c) => {
      c.price = { minor: 459900, currency: "ARS" };
      (c.context as Mutable).advertisedPrevious = null;
    });
    expect(isValid(ObservationRequestSchema, ars)).toBe(false);
  });

  it.each([0, -1, 1.5])("rechaza precio %d (nunca 0 ni decimales)", (minor) => {
    expect(
      isValid(
        ObservationRequestSchema,
        withChange((c) => (c.price = { minor, currency: "MXN" })),
      ),
    ).toBe(false);
  });

  it("rechaza disponibilidad sin stock", () => {
    const out = withChange((c) => ((c.context as Mutable).availability = "out_of_stock"));
    expect(isValid(ObservationRequestSchema, out)).toBe(false);
  });

  it("rechaza tipo de producto o ID mal formado", () => {
    expect(
      isValid(
        ObservationRequestSchema,
        withChange((c) => ((c.product as Mutable).kind = "shop")),
      ),
    ).toBe(false);
    expect(
      isValid(
        ObservationRequestSchema,
        withChange((c) => ((c.product as Mutable).mlId = "MLM-123")),
      ),
    ).toBe(false);
  });

  it("rechaza un ID de instalación que no es UUID", () => {
    expect(
      isValid(
        ObservationRequestSchema,
        withChange((c) => (c.installationId = "abc")),
      ),
    ).toBe(false);
  });
});

describe("ObservationResponseSchema", () => {
  it("acepta accepted y duplicate", () => {
    expect(isValid(ObservationResponseSchema, { result: "accepted", observationId: "01J0" })).toBe(
      true,
    );
    expect(isValid(ObservationResponseSchema, { result: "duplicate" })).toBe(true);
    expect(isValid(ObservationResponseSchema, { result: "other" })).toBe(false);
  });
});

describe("HistoryQuerySchema", () => {
  it("exige los cuatro parámetros", () => {
    const query = { siteId: "MLM", kind: "catalog", mlId: "MLM000001", variantKey: "default" };
    expect(isValid(HistoryQuerySchema, query)).toBe(true);
    expect(isValid(HistoryQuerySchema, { ...query, variantKey: undefined })).toBe(false);
  });
});

describe("HistoryResponseSchema", () => {
  it("acepta la respuesta vacía", () => {
    const empty = {
      variantId: "MLM:catalog:MLM000002:default",
      currency: "MXN",
      firstObservedAt: null,
      points: [],
      levels90d: [],
      lastCorroborated: null,
      generatedAt: 1795000060000,
    };
    expect(isValid(HistoryResponseSchema, empty)).toBe(true);
  });

  it("acepta la respuesta con datos del contrato", () => {
    const full = {
      variantId: "MLM:catalog:MLM123456:MLM123457",
      currency: "MXN",
      firstObservedAt: 1790000000000,
      points: [
        {
          day: "2026-10-01",
          price: { minor: 499900, currency: "MXN" },
          support: "corroborated",
          independentInstallations: 4,
          firstSeenAt: 1790000000000,
          lastSeenAt: 1790030000000,
        },
      ],
      levels90d: [
        {
          price: { minor: 639900, currency: "MXN" },
          support: "corroborated",
          independentInstallations: 7,
          distinctDays: 3,
          lastSeenAt: 1793000000000,
        },
      ],
      lastCorroborated: { price: { minor: 459900, currency: "MXN" }, at: 1795000000000 },
      generatedAt: 1795000060000,
    };
    expect(isValid(HistoryResponseSchema, full)).toBe(true);
    expect(
      isValid(HistoryResponseSchema, {
        ...full,
        points: [{ ...full.points[0], day: "1/10/2026" }],
      }),
    ).toBe(false);
  });
});

describe("LatestRequestSchema", () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `MLM:catalog:MLM${i + 1}:default`);

  it("acepta de 1 a 50 IDs", () => {
    expect(isValid(LatestRequestSchema, { variantIds: ids(1) })).toBe(true);
    expect(isValid(LatestRequestSchema, { variantIds: ids(50) })).toBe(true);
  });

  it.each([0, 51])("rechaza %i IDs", (n) => {
    expect(isValid(LatestRequestSchema, { variantIds: ids(n) })).toBe(false);
  });

  it("acepta respuestas con y sin último precio", () => {
    const response = {
      variants: [
        {
          variantId: "MLM:catalog:MLM1:default",
          latest: {
            price: { minor: 449900, currency: "MXN" },
            at: 1795100000000,
            support: "corroborated",
          },
          previous: { price: { minor: 459900, currency: "MXN" }, at: 1795000000000 },
        },
        { variantId: "MLM:catalog:MLM2:default", latest: null, previous: null },
      ],
    };
    expect(isValid(LatestResponseSchema, response)).toBe(true);
  });
});

describe("ExtractionFailureRequestSchema", () => {
  it("acepta motivos del enumerado y rechaza otros", () => {
    const body = {
      siteId: "MLM",
      pageKind: "catalog",
      reason: "price_sources_disagree",
      parserVersion: "1.0.0",
      extensionVersion: "0.1.0",
    };
    expect(isValid(ExtractionFailureRequestSchema, body)).toBe(true);
    expect(isValid(ExtractionFailureRequestSchema, { ...body, reason: "boom" })).toBe(false);
    expect(isValid(ExtractionFailureRequestSchema, { ...body, url: "https://x" })).toBe(false);
  });
});
