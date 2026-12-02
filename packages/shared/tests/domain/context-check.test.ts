import { describe, expect, it } from "vitest";
import { checkContext, titleSimilarity } from "../../src/domain/context-check.ts";

describe("titleSimilarity", () => {
  it("normaliza mayúsculas, acentos y puntuación", () => {
    expect(titleSimilarity("Ánfora de Barro, Bruñido!", "anfora de barro brunido")).toBe(1);
  });

  it("Jaccard por tokens", () => {
    expect(titleSimilarity("a b c d", "a b x y")).toBeCloseTo(2 / 6);
  });
});

describe("checkContext", () => {
  const canonical = {
    canonicalTitle: "Samsung Galaxy A56 5g 256 Gb Graphite",
    knownSellerId: "123",
  };

  it("acepta títulos parecidos", () => {
    const observation = {
      kind: "catalog" as const,
      title: "Samsung Galaxy A56 5G 256GB Graphite",
      sellerId: "999",
    };
    expect(checkContext(observation, canonical)).toBe(true);
  });

  it("rechaza un título con similitud < 0,5", () => {
    expect(
      checkContext({ kind: "catalog", title: "Licuadora Oster 600 W", sellerId: null }, canonical),
    ).toBe(false);
  });

  it("sin título canónico no se descarta", () => {
    expect(
      checkContext(
        { kind: "item", title: "Cualquier cosa", sellerId: "1" },
        { canonicalTitle: null, knownSellerId: null },
      ),
    ).toBe(true);
  });

  it("en una publicación, un vendedor distinto al conocido es contradictorio", () => {
    const item = { kind: "item" as const, title: canonical.canonicalTitle, sellerId: "999" };
    expect(checkContext(item, canonical)).toBe(false);
    expect(checkContext({ ...item, sellerId: "123" }, canonical)).toBe(true);
    expect(checkContext({ ...item, sellerId: null }, canonical)).toBe(true);
  });

  it("en catálogo el vendedor nunca se compara (cambia con la oferta ganadora)", () => {
    expect(
      checkContext(
        { kind: "catalog", title: canonical.canonicalTitle, sellerId: "999" },
        canonical,
      ),
    ).toBe(true);
  });
});
