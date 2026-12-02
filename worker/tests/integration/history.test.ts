import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { DAY, FakeClock, seedPoints, T0, testApp, testDeps } from "../support.ts";

const QUERY = "siteId=MLM&kind=catalog&mlId=MLM000001&variantKey=default";
const VARIANT = "MLM:catalog:MLM000001:default";

describe("GET /v1/history", () => {
  it("una variante sin datos responde 200 con historial vacío", async () => {
    const api = testApp();
    const response = await api.get(
      "/v1/history?siteId=MLM&kind=catalog&mlId=MLM999999&variantKey=default",
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      variantId: "MLM:catalog:MLM999999:default",
      currency: "MXN",
      firstObservedAt: null,
      points: [],
      levels90d: [],
      lastCorroborated: null,
      generatedAt: T0,
    });
  });

  it("devuelve puntos, niveles de 90 días, último corroborado y primera observación", async () => {
    const now = T0 + 100 * DAY;
    await seedPoints(VARIANT, [
      { at: T0, minor: 9000, support: "unconfirmed", installations: 1 },
      { at: T0 + DAY, minor: 10000 },
      { at: T0 + 95 * DAY, minor: 10050, installations: 6 },
      { at: T0 + 96 * DAY, minor: 12000 },
    ]);
    await env.DB.prepare(
      "UPDATE variants SET last_corroborated_price_minor = 12000, last_corroborated_at = ? WHERE id = ?",
    )
      .bind(T0 + 96 * DAY, VARIANT)
      .run();
    const api = testApp(testDeps(new FakeClock(now)));
    const body = (await (await api.get(`/v1/history?${QUERY}`)).json()) as Record<string, unknown>;
    expect(body.points).toHaveLength(4);
    expect(body.firstObservedAt).toBe(T0 + DAY);
    expect(body.lastCorroborated).toEqual({
      price: { minor: 12000, currency: "MXN" },
      at: T0 + 96 * DAY,
    });
    expect(body.levels90d).toEqual([
      {
        price: { minor: 10050, currency: "MXN" },
        support: "corroborated",
        independentInstallations: 6,
        distinctDays: 1,
        lastSeenAt: T0 + 95 * DAY,
      },
      {
        price: { minor: 12000, currency: "MXN" },
        support: "corroborated",
        independentInstallations: 3,
        distinctDays: 1,
        lastSeenAt: T0 + 96 * DAY,
      },
    ]);
  });

  it("un parámetro ausente o inválido es 400 invalid_request", async () => {
    const api = testApp();
    const missing = await api.get("/v1/history?siteId=MLM&kind=catalog&mlId=MLM000001");
    const invalid = await api.get(
      "/v1/history?siteId=MLA&kind=catalog&mlId=MLA1&variantKey=default",
    );
    expect(missing.status).toBe(400);
    expect(await missing.json()).toMatchObject({ error: { code: "invalid_request" } });
    expect(invalid.status).toBe(400);
  });

  it("se puede cachear 60 s en el borde", async () => {
    const response = await testApp().get(`/v1/history?${QUERY}`);
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=60");
  });

  it("una nueva versión de la variante invalida la caché", async () => {
    // Variante propia: la caché del borde sobrevive entre pruebas del archivo.
    const variant = "MLM:catalog:MLM000002:default";
    const query = "siteId=MLM&kind=catalog&mlId=MLM000002&variantKey=default";
    const api = testApp();
    await seedPoints(variant, [{ at: T0, minor: 10000 }]);
    expect(
      ((await (await api.get(`/v1/history?${query}`)).json()) as { points: unknown[] }).points,
    ).toHaveLength(1);
    await seedPoints(variant, [{ at: T0 + DAY, minor: 11000 }]);
    // Misma versión: se sirve la respuesta cacheada.
    expect(
      ((await (await api.get(`/v1/history?${query}`)).json()) as { points: unknown[] }).points,
    ).toHaveLength(1);
    await env.DB.prepare("UPDATE variants SET version = version + 1 WHERE id = ?")
      .bind(variant)
      .run();
    expect(
      ((await (await api.get(`/v1/history?${query}`)).json()) as { points: unknown[] }).points,
    ).toHaveLength(2);
  });

  it("la petición no necesita ni acepta ID de instalación", async () => {
    const response = await testApp().get(
      `/v1/history?${QUERY}&installationId=7d3c2b1a-4e5f-4a6b-8c7d-9e0f1a2b3c4d`,
    );
    expect(response.status).toBe(400);
  });
});
