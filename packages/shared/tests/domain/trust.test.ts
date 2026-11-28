import { describe, expect, it } from "vitest";
import { computeTrust, isDiscrepancy, tallyTrust } from "../../src/domain/trust.ts";
import { DAY, HOUR } from "../support/fakes.ts";

const NOW = Date.UTC(2026, 10, 15);
const base = {
  createdAt: NOW - 4 * DAY,
  activeDays: 3,
  matches: 0,
  discrepancies: 0,
  excluded: false,
};

describe("computeTrust", () => {
  it("trust_score = matches − 3 × discrepancias", () => {
    expect(computeTrust({ ...base, matches: 10, discrepancies: 2 }, NOW).trustScore).toBe(4);
    expect(computeTrust({ ...base, matches: 2, discrepancies: 1 }, NOW).trustScore).toBe(-1);
  });

  it("habilitada con edad ≥ 72 h, ≥ 2 días activos, puntuación ≥ 0 y no excluida", () => {
    expect(computeTrust(base, NOW).eligible).toBe(true);
    expect(computeTrust({ ...base, createdAt: NOW - 72 * HOUR }, NOW).eligible).toBe(true);
  });

  it.each([
    ["edad < 72 h", { createdAt: NOW - 72 * HOUR + 1 }],
    ["un solo día activo", { activeDays: 1 }],
    ["puntuación negativa", { matches: 2, discrepancies: 1 }],
    ["excluida", { excluded: true }],
  ])("no habilitada con %s", (_, change) => {
    expect(computeTrust({ ...base, ...change }, NOW).eligible).toBe(false);
  });
});

describe("tallyTrust", () => {
  it("cuenta coincidencias (corroborada/verificada con ≥ 2 instalaciones más) y discrepancias", () => {
    const tally = tallyTrust([
      { status: "corroborated", independentCount: 3, discrepant: false },
      { status: "verified", independentCount: 3, discrepant: false },
      { status: "corroborated", independentCount: 2, discrepant: false }, // sin 2 instalaciones más
      { status: "discarded", independentCount: 0, discrepant: false },
      { status: "unconfirmed", independentCount: 1, discrepant: true },
      { status: "unconfirmed", independentCount: 1, discrepant: false },
    ]);
    expect(tally).toEqual({ matches: 2, discrepancies: 2 });
  });
});

describe("isDiscrepancy", () => {
  const confirmed = [{ price: { minor: 10000, currency: "MXN" }, at: NOW }];
  const own = (minor: number, at = NOW + 30 * 60_000, status = "unconfirmed" as const) => ({
    price: { minor, currency: "MXN" },
    observedAt: at,
    status,
  });

  it("difiere > 1 % de un precio confirmado en ±1 h y nunca se corroboró", () => {
    expect(isDiscrepancy(own(12000), confirmed)).toBe(true);
  });

  it("no lo es dentro de ±1 %, fuera de ±1 h o si quedó corroborada", () => {
    expect(isDiscrepancy(own(10050), confirmed)).toBe(false);
    expect(isDiscrepancy(own(12000, NOW + 2 * HOUR), confirmed)).toBe(false);
    expect(isDiscrepancy({ ...own(12000), status: "corroborated" }, confirmed)).toBe(false);
  });
});
