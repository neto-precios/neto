import { describe, expect, it } from "vitest";
import { prioritizeVerification } from "../../src/domain/verification-priority.ts";
import { DAY, HOUR } from "../support/fakes.ts";

const base = {
  wouldChangeVerdict: false,
  deviationFromLastCorroborated: 0,
  installationAgeMs: 30 * DAY,
};

describe("prioritizeVerification", () => {
  it("ordena: cambiaría un veredicto > gran diferencia > instalación nueva", () => {
    const queue = prioritizeVerification([
      { observationId: "nueva", ...base, installationAgeMs: 10 * HOUR },
      { observationId: "nada", ...base },
      { observationId: "veredicto", ...base, wouldChangeVerdict: true },
      { observationId: "diferencia", ...base, deviationFromLastCorroborated: 0.6 },
    ]);
    expect(queue.map((q) => q.observationId)).toEqual(["veredicto", "diferencia", "nueva", "nada"]);
  });

  it("explica la puntuación con reasons[]", () => {
    const [entry] = prioritizeVerification([
      {
        observationId: "o1",
        wouldChangeVerdict: true,
        deviationFromLastCorroborated: 0.7,
        installationAgeMs: HOUR,
      },
    ]);
    expect(entry?.reasons).toEqual([
      "would_change_verdict",
      "large_difference",
      "new_installation",
    ]);
    expect(entry?.score).toBeGreaterThan(0);
  });

  it("una combinación no supera nunca a una razón de rango mayor", () => {
    const queue = prioritizeVerification([
      {
        observationId: "diff+nueva",
        wouldChangeVerdict: false,
        deviationFromLastCorroborated: 0.9,
        installationAgeMs: HOUR,
      },
      { observationId: "veredicto", ...base, wouldChangeVerdict: true },
    ]);
    expect(queue[0]?.observationId).toBe("veredicto");
  });

  it("con la misma puntuación, más diferencia primero", () => {
    const queue = prioritizeVerification([
      { observationId: "a", ...base, deviationFromLastCorroborated: 0.55 },
      { observationId: "b", ...base, deviationFromLastCorroborated: 0.8 },
    ]);
    expect(queue.map((q) => q.observationId)).toEqual(["b", "a"]);
  });
});
