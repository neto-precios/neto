import { describe, expect, it } from "vitest";
import { DAY, seedPoints, T0, testApp } from "../support.ts";

const A = "MLM:catalog:MLM47104346:MLM51032045";
const B = "MLM:catalog:MLM47104346:MLM47112282";

describe("POST /v1/variants/latest", () => {
  it("devuelve el último precio confirmado y el anterior distinto", async () => {
    await seedPoints(A, [
      { at: T0, minor: 459900 },
      { at: T0 + DAY, minor: 460100 }, // mismo nivel (±1 %): no es "anterior"
      { at: T0 + 2 * DAY, minor: 449900, support: "verified" },
      { at: T0 + 3 * DAY, minor: 100, support: "unconfirmed" },
    ]);
    const response = await testApp().post("/v1/variants/latest", { variantIds: [A] });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      variants: [
        {
          variantId: A,
          latest: {
            price: { minor: 449900, currency: "MXN" },
            at: T0 + 2 * DAY,
            support: "verified",
          },
          previous: { price: { minor: 460100, currency: "MXN" }, at: T0 + DAY },
        },
      ],
    });
  });

  it("una variante desconocida o solo con precios sin confirmar devuelve latest null", async () => {
    await seedPoints(B, [{ at: T0, minor: 100, support: "unconfirmed" }]);
    const body = (await (
      await testApp().post("/v1/variants/latest", { variantIds: [B, "MLM:catalog:MLM1:default"] })
    ).json()) as {
      variants: unknown[];
    };
    expect(body.variants).toEqual([
      { variantId: B, latest: null, previous: null },
      { variantId: "MLM:catalog:MLM1:default", latest: null, previous: null },
    ]);
  });

  it.each([0, 51])("400 con %i IDs", async (n) => {
    const variantIds = Array.from({ length: n }, (_, i) => `MLM:catalog:MLM${i + 1}:default`);
    expect((await testApp().post("/v1/variants/latest", { variantIds })).status).toBe(400);
  });

  it("no acepta ID de instalación (las lecturas no lo llevan, R9)", async () => {
    const response = await testApp().post("/v1/variants/latest", {
      variantIds: [A],
      installationId: "x",
    });
    expect(response.status).toBe(400);
  });
});
