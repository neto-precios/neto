import { describe, expect, it } from "vitest";
import { recomputeDirtyVariants } from "../../src/services/recompute.ts";
import { recomputeTrust } from "../../src/services/trust-job.ts";
import {
  ADMIN,
  eligibleInstallation,
  HOUR,
  observationBody,
  rows,
  T0,
  testApp,
  uuid,
  VARIANT_A,
} from "../support.ts";

async function submit(
  api: ReturnType<typeof testApp>,
  installation: string,
  ip: string,
  minor: number,
  previous: number | null = null,
) {
  const body = observationBody(installation, api.deps.clock.now(), {
    price: { minor, currency: "MXN" },
    context: {
      ...observationBody(installation, 0).context,
      advertisedPrevious: previous ? { minor: previous, currency: "MXN" } : null,
    },
  });
  expect((await api.post("/v1/observations", body, { "CF-Connecting-IP": ip })).status).toBe(202);
}

const verification = (
  minor: number,
  result: "confirmed" | "contradicted",
  checkedAt = T0 + HOUR,
) => ({
  variantId: VARIANT_A,
  price: { minor, currency: "MXN" },
  checkedAt,
  result,
  note: "comprobado en la página",
});

describe("POST /admin/verifications", () => {
  it("una verificación que confirma convierte en verified las observaciones a ±1 % en ±12 h", async () => {
    const api = testApp();
    await submit(api, uuid(), "203.0.113.1", 709900);
    const response = await api.post(
      "/admin/verifications",
      verification(710500, "confirmed"),
      ADMIN,
    );
    expect(response.status).toBe(201);
    expect(await rows("SELECT method, result FROM verifications")).toEqual([
      { method: "manual", result: "confirmed" },
    ]);
    expect(await rows("SELECT dirty_since FROM variants")).toEqual([{ dirty_since: T0 }]);
    await recomputeDirtyVariants(api.deps);
    expect(await rows("SELECT status FROM observations")).toEqual([{ status: "verified" }]);
    expect(await rows("SELECT support FROM price_points")).toEqual([{ support: "verified" }]);
  });

  it("una verificación que contradice descarta la observación y suma una discrepancia a su instalación", async () => {
    const api = testApp();
    const installation = uuid();
    await submit(api, installation, "203.0.113.1", 100);
    await api.post("/admin/verifications", verification(709900, "confirmed"), ADMIN);
    await recomputeDirtyVariants(api.deps);
    expect(await rows("SELECT status, status_reason FROM observations")).toEqual([
      { status: "discarded", status_reason: "verification_contradicted" },
    ]);
    await recomputeTrust(api.deps);
    expect(
      await rows("SELECT discrepancies FROM installations WHERE id = ?", installation),
    ).toEqual([{ discrepancies: 1 }]);
  });

  it("404 si la variante no existe y 400 si el cuerpo no es válido", async () => {
    const api = testApp();
    expect(
      (await api.post("/admin/verifications", verification(1, "confirmed"), ADMIN)).status,
    ).toBe(404);
    expect(
      (
        await api.post(
          "/admin/verifications",
          { ...verification(1, "confirmed"), method: "api" },
          ADMIN,
        )
      ).status,
    ).toBe(400);
  });

  it("requiere el token de administración", async () => {
    expect(
      (await testApp().post("/admin/verifications", verification(1, "confirmed"))).status,
    ).toBe(401);
  });
});

describe("GET /admin/verification-queue", () => {
  it("prioriza lo que cambiaría un veredicto, luego diferencias grandes y luego instalaciones nuevas", async () => {
    const api = testApp();
    // Último corroborado de la variante: 709900.
    for (const n of [1, 2, 3])
      await submit(api, await eligibleInstallation(), `203.0.113.${n}`, 709900, 999900);
    await recomputeDirtyVariants(api.deps);
    api.deps.clock.advance(HOUR);
    const veteran = await eligibleInstallation();
    await submit(api, veteran, "198.51.100.1", 999900); // coincide con el precio anterior anunciado
    await submit(api, await eligibleInstallation(), "198.51.100.2", 200000); // −72 %
    await submit(api, uuid(), "198.51.100.3", 712000); // instalación nueva

    const response = await api.get("/admin/verification-queue?limit=2", { headers: ADMIN });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      queue: Array<{ price: { minor: number }; reasons: string[] }>;
    };
    expect(body.queue.map((q) => [q.price.minor, q.reasons])).toEqual([
      [999900, ["would_change_verdict"]],
      [200000, ["large_difference"]],
    ]);
  });
});
