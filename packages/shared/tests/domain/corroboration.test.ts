import { describe, expect, it } from "vitest";
import {
  evaluateObservation,
  type ObservationForEvaluation,
  type VerificationForEvaluation,
} from "../../src/domain/corroboration.ts";
import { HOUR } from "../support/fakes.ts";

const T = Date.UTC(2026, 10, 15, 12);
const mxn = (minor: number) => ({ minor, currency: "MXN" });

let seq = 0;
function obs(overrides: Partial<ObservationForEvaluation> = {}): ObservationForEvaluation {
  seq += 1;
  return {
    id: `o${seq}`,
    installationId: `i${seq}`,
    netGroup: `n${seq}`,
    observedAt: T,
    price: mxn(10000),
    eligible: true,
    excluded: false,
    contextOk: true,
    ...overrides,
  };
}

const evaluate = (
  target: ObservationForEvaluation,
  others: ObservationForEvaluation[],
  verifications: VerificationForEvaluation[] = [],
  lastCorroborated: { minor: number; currency: string } | null = null,
) => evaluateObservation(target, [target, ...others], verifications, lastCorroborated);

describe("evaluateObservation", () => {
  it("3 instalaciones habilitadas a ±1 % en ±12 h → corroborated", () => {
    const target = obs();
    const result = evaluate(target, [
      obs({ price: mxn(10090), observedAt: T + 11 * HOUR }),
      obs({ observedAt: T - 12 * HOUR }),
    ]);
    expect(result).toEqual({ status: "corroborated", reason: null, independentCount: 3 });
  });

  it("con 2 instalaciones queda unconfirmed", () => {
    expect(evaluate(obs(), [obs()])).toEqual({
      status: "unconfirmed",
      reason: null,
      independentCount: 2,
    });
  });

  it("fuera de la ventana de ±12 h o de ±1 % no cuenta", () => {
    const result = evaluate(obs(), [
      obs({ observedAt: T + 12 * HOUR + 1 }),
      obs({ price: mxn(10200) }),
      obs(),
    ]);
    expect(result.independentCount).toBe(2);
  });

  it("dos instalaciones con el mismo net_group cuentan como una (FR-012a)", () => {
    const result = evaluate(obs({ netGroup: "casa" }), [obs({ netGroup: "casa" }), obs()]);
    expect(result).toMatchObject({ status: "unconfirmed", independentCount: 2 });
  });

  it("varias observaciones de la misma instalación cuentan como una", () => {
    const target = obs({ installationId: "a" });
    const result = evaluate(target, [
      obs({ installationId: "a" }),
      obs({ installationId: "a" }),
      obs(),
    ]);
    expect(result.independentCount).toBe(2);
  });

  it("las instalaciones no habilitadas no cuentan", () => {
    const result = evaluate(obs(), [obs({ eligible: false }), obs({ eligible: false }), obs()]);
    expect(result).toMatchObject({ status: "unconfirmed", independentCount: 2 });
  });

  it("una observación de instalación no habilitada puede quedar corroborada por otras", () => {
    const result = evaluate(obs({ eligible: false }), [obs(), obs(), obs()]);
    expect(result).toMatchObject({ status: "corroborated", independentCount: 3 });
  });

  it("observaciones de instalaciones excluidas o con contexto contradictorio no corroboran", () => {
    const result = evaluate(obs(), [obs({ excluded: true }), obs({ contextOk: false }), obs()]);
    expect(result.independentCount).toBe(2);
  });

  it("sin grupo de red (anonimizada) se usa la instalación como grupo", () => {
    const result = evaluate(obs({ netGroup: null }), [
      obs({ netGroup: null }),
      obs({ netGroup: null }),
    ]);
    expect(result.independentCount).toBe(3);
  });

  describe("cambio grande (FR-012e)", () => {
    const last = mxn(20001); // 10000 difiere > 50 %

    it("con 3 queda unconfirmed y con 6 corroborated", () => {
      expect(evaluate(obs(), [obs(), obs()], [], last)).toMatchObject({
        status: "unconfirmed",
        independentCount: 3,
      });
      expect(evaluate(obs(), [obs(), obs(), obs(), obs(), obs()], [], last)).toMatchObject({
        status: "corroborated",
      });
    });

    it("un cambio de exactamente 50 % usa el umbral normal", () => {
      expect(evaluate(obs(), [obs(), obs()], [], mxn(20000))).toMatchObject({
        status: "corroborated",
      });
    });
  });

  describe("descarte y prioridad", () => {
    it("instalación excluida → discarded installation_excluded", () => {
      expect(evaluate(obs({ excluded: true }), [obs(), obs()])).toEqual({
        status: "discarded",
        reason: "installation_excluded",
        independentCount: 2,
      });
    });

    it("contexto contradictorio → discarded context_mismatch", () => {
      expect(evaluate(obs({ contextOk: false }), [obs(), obs()])).toMatchObject({
        status: "discarded",
        reason: "context_mismatch",
      });
    });

    it("una verificación que confirma el precio a ±1 % en ±12 h → verified, aunque no haya más instalaciones", () => {
      const verification = {
        checkedAt: T + 6 * HOUR,
        price: mxn(10080),
        result: "confirmed" as const,
      };
      expect(evaluate(obs(), [], [verification])).toMatchObject({
        status: "verified",
        reason: null,
      });
    });

    it("una verificación que confirma otro precio contradice la observación → discarded", () => {
      const verification = {
        checkedAt: T - 6 * HOUR,
        price: mxn(12000),
        result: "confirmed" as const,
      };
      expect(evaluate(obs(), [obs(), obs()], [verification])).toMatchObject({
        status: "discarded",
        reason: "verification_contradicted",
      });
    });

    it("una verificación que desmiente ese precio → discarded", () => {
      const verification = { checkedAt: T, price: mxn(10000), result: "contradicted" as const };
      expect(evaluate(obs(), [obs(), obs()], [verification])).toMatchObject({
        status: "discarded",
      });
    });

    it("las verificaciones fuera de ±12 h no afectan", () => {
      const verification = {
        checkedAt: T + 13 * HOUR,
        price: mxn(12000),
        result: "confirmed" as const,
      };
      expect(evaluate(obs(), [obs(), obs()], [verification])).toMatchObject({
        status: "corroborated",
      });
    });

    it("discarded prevalece sobre verified", () => {
      const verification = { checkedAt: T, price: mxn(10000), result: "confirmed" as const };
      expect(evaluate(obs({ excluded: true }), [], [verification])).toMatchObject({
        status: "discarded",
      });
    });

    it("verified prevalece sobre corroborated", () => {
      const verification = { checkedAt: T, price: mxn(10000), result: "confirmed" as const };
      expect(evaluate(obs(), [obs(), obs()], [verification])).toMatchObject({ status: "verified" });
    });
  });
});
