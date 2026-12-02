import { describe, expect, it } from "vitest";
import { decideAlert } from "../../src/domain/alerts.ts";

const mxn = (minor: number) => ({ minor, currency: "MXN" });
const latest = (
  minor: number,
  support: "unconfirmed" | "corroborated" | "verified" = "corroborated",
) => ({
  price: mxn(minor),
  support,
});

describe("decideAlert", () => {
  describe("con precio objetivo", () => {
    const watch = { targetPriceMinor: 500000, lastNotifiedPriceMinor: null };

    it("avisa si el último precio confirmado ≤ objetivo", () => {
      expect(decideAlert(watch, latest(499900), null)).toEqual({
        notify: true,
        price: mxn(499900),
      });
      expect(decideAlert(watch, latest(500000, "verified"), null)).toEqual({
        notify: true,
        price: mxn(500000),
      });
    });

    it("no avisa por encima del objetivo", () => {
      expect(decideAlert(watch, latest(500100), mxn(600000))).toEqual({ notify: false });
    });

    it("no repite el aviso del mismo precio", () => {
      expect(
        decideAlert({ ...watch, lastNotifiedPriceMinor: 499900 }, latest(499900), null),
      ).toEqual({ notify: false });
      expect(
        decideAlert({ ...watch, lastNotifiedPriceMinor: 499900 }, latest(480000), null),
      ).toMatchObject({ notify: true });
    });
  });

  describe("sin precio objetivo", () => {
    const watch = { targetPriceMinor: null, lastNotifiedPriceMinor: null };

    it("avisa si el último precio es menor que el anterior", () => {
      expect(decideAlert(watch, latest(449900), mxn(459900))).toEqual({
        notify: true,
        price: mxn(449900),
      });
    });

    it("no avisa si subió, se mantuvo o no hay anterior", () => {
      expect(decideAlert(watch, latest(469900), mxn(459900))).toEqual({ notify: false });
      expect(decideAlert(watch, latest(459900), mxn(459900))).toEqual({ notify: false });
      expect(decideAlert(watch, latest(459900), null)).toEqual({ notify: false });
    });

    it("no repite el aviso del mismo precio", () => {
      expect(
        decideAlert({ ...watch, lastNotifiedPriceMinor: 449900 }, latest(449900), mxn(459900)),
      ).toEqual({ notify: false });
    });
  });

  it("un precio sin confirmar nunca avisa (FR-017)", () => {
    expect(
      decideAlert(
        { targetPriceMinor: 500000, lastNotifiedPriceMinor: null },
        latest(1, "unconfirmed"),
        mxn(9),
      ),
    ).toEqual({
      notify: false,
    });
  });

  it("sin último precio no avisa", () => {
    expect(
      decideAlert({ targetPriceMinor: 500000, lastNotifiedPriceMinor: null }, null, null),
    ).toEqual({ notify: false });
  });

  it("no compara monedas distintas", () => {
    const previous = { minor: 999999, currency: "USD" };
    expect(
      decideAlert({ targetPriceMinor: null, lastNotifiedPriceMinor: null }, latest(1000), previous),
    ).toEqual({ notify: false });
  });
});
