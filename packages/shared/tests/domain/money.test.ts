import { describe, expect, it } from "vitest";
import { parsePriceText, withinTolerance } from "../../src/domain/money.ts";

describe("parsePriceText", () => {
  it.each([
    ["$4,599", 459900],
    ["$4,599.50", 459950],
    ["$ 1,234,567.8", 123456780],
    ["4599", 459900],
    ["4599.5", 459950],
    ["0.29", 29],
  ])("convierte %s a %i unidades mínimas", (text, minor) => {
    expect(parsePriceText(text, "MXN")).toEqual({ minor, currency: "MXN" });
  });

  it("no pierde precisión donde un float la perdería", () => {
    // 1.15 * 100 === 114.99999999999999 en coma flotante.
    expect(parsePriceText("1.15", "MXN")?.minor).toBe(115);
  });

  it("acepta números de las fuentes estructuradas", () => {
    expect(parsePriceText(4599.5, "MXN")).toEqual({ minor: 459950, currency: "MXN" });
  });

  it.each([
    "",
    "   ",
    "$",
    "abc",
    "$0",
    "0",
    "-10",
    "$-4,599",
    "4,59",
    "1.234",
    "4.599,50",
    null,
    undefined,
  ])("devuelve ausencia (nunca 0) para %j", (text) => {
    expect(parsePriceText(text, "MXN")).toBeNull();
  });

  it("rechaza números no finitos o no positivos", () => {
    expect(parsePriceText(Number.NaN, "MXN")).toBeNull();
    expect(parsePriceText(Number.POSITIVE_INFINITY, "MXN")).toBeNull();
    expect(parsePriceText(0, "MXN")).toBeNull();
    expect(parsePriceText(-5, "MXN")).toBeNull();
  });
});

describe("withinTolerance", () => {
  const mxn = (minor: number) => ({ minor, currency: "MXN" });

  it("acepta diferencias de hasta ±1 % en ambos sentidos", () => {
    expect(withinTolerance(mxn(10000), mxn(10100))).toBe(true);
    expect(withinTolerance(mxn(10100), mxn(10000))).toBe(true);
    expect(withinTolerance(mxn(10000), mxn(9900))).toBe(true);
    expect(withinTolerance(mxn(9900), mxn(10000))).toBe(true);
  });

  it("rechaza diferencias mayores al 1 %", () => {
    expect(withinTolerance(mxn(10000), mxn(10102))).toBe(false);
    expect(withinTolerance(mxn(10102), mxn(10000))).toBe(false);
  });

  it("devuelve false con monedas distintas", () => {
    expect(withinTolerance(mxn(10000), { minor: 10000, currency: "ARS" })).toBe(false);
  });
});
