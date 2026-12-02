import { describe, expect, it } from "vitest";
import { HOUR, observationBody, rows, T0, testApp, uuid, VARIANT_A } from "../support.ts";

const IP = { "CF-Connecting-IP": "203.0.113.10" };

describe("POST /v1/observations", () => {
  it("202 con ID, guarda la observación unconfirmed con la hora de recepción y marca la variante", async () => {
    const api = testApp();
    const installation = uuid();
    const response = await api.post(
      "/v1/observations",
      observationBody(installation, T0 - 60_000),
      IP,
    );
    expect(response.status).toBe(202);
    const body = (await response.json()) as { result: string; observationId: string };
    expect(body.result).toBe("accepted");
    const [stored] = await rows("SELECT * FROM observations");
    expect(stored).toMatchObject({
      id: body.observationId,
      variant_id: VARIANT_A,
      installation_id: installation,
      observed_at: T0,
      client_observed_at: T0 - 60_000,
      price_minor: 709900,
      status: "unconfirmed",
      advertised_previous_minor: 999900,
    });
    expect(stored?.net_group).toEqual(expect.any(String));
    expect(await rows("SELECT dirty_since FROM variants")).toEqual([{ dirty_since: T0 }]);
    expect(await rows("SELECT id, eligible FROM installations")).toEqual([
      { id: installation, eligible: 0 },
    ]);
  });

  it("200 duplicate: misma instalación, variante y precio en 6 h", async () => {
    const api = testApp();
    const installation = uuid();
    await api.post("/v1/observations", observationBody(installation, T0), IP);
    api.deps.clock.advance(5 * HOUR);
    const again = await api.post(
      "/v1/observations",
      observationBody(installation, T0 + 5 * HOUR),
      IP,
    );
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ result: "duplicate" });
    api.deps.clock.advance(HOUR + 1);
    const later = await api.post(
      "/v1/observations",
      observationBody(installation, T0 + 6 * HOUR + 1),
      IP,
    );
    expect(later.status).toBe(202);
    expect(await rows("SELECT id FROM observations")).toHaveLength(2);
  });

  it.each([
    ["clave extra", (b: Record<string, unknown>) => ({ ...b, zip: "01000" })],
    [
      "moneda distinta a la del sitio",
      (b: Record<string, unknown>) => ({
        ...b,
        price: { minor: 1, currency: "ARS" },
        context: { ...(b.context as object), advertisedPrevious: null },
      }),
    ],
    [
      "desfase de reloj > 10 min",
      (b: Record<string, unknown>) => ({ ...b, clientObservedAt: T0 - 10 * 60_000 - 1 }),
    ],
    [
      "desfase hacia el futuro",
      (b: Record<string, unknown>) => ({ ...b, clientObservedAt: T0 + 10 * 60_000 + 1 }),
    ],
  ])("400 por %s, sin guardar nada", async (_, change) => {
    const response = await testApp().post(
      "/v1/observations",
      change(observationBody(uuid(), T0)),
      IP,
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_request" } });
    expect(await rows("SELECT id FROM observations")).toEqual([]);
  });

  it("429 con Retry-After al superar 60 observaciones/hora por instalación", async () => {
    const api = testApp();
    const installation = uuid();
    for (let i = 0; i < 60; i++) {
      const body = observationBody(installation, T0, {
        price: { minor: 100000 + i, currency: "MXN" },
        context: { ...observationBody(installation, T0).context, advertisedPrevious: null },
      });
      expect((await api.post("/v1/observations", body, IP)).status).toBe(202);
    }
    const over = await api.post(
      "/v1/observations",
      observationBody(installation, T0, {
        price: { minor: 1, currency: "MXN" },
        context: { ...observationBody(installation, T0).context, advertisedPrevious: null },
      }),
      IP,
    );
    expect(over.status).toBe(429);
    expect(over.headers.get("Retry-After")).toMatch(/^\d+$/);
    expect(await over.json()).toMatchObject({ error: { code: "rate_limited" } });
    expect(await rows("SELECT id FROM observations")).toHaveLength(60);
  });

  it("429 al superar 300 observaciones/hora por grupo de red", async () => {
    const api = testApp();
    const statements = [];
    for (let i = 0; i < 300; i++)
      statements.push(
        api.post(
          "/v1/observations",
          observationBody(uuid(), T0, { variant: { key: `V${i}`, attributes: null } }),
          IP,
        ),
      );
    const statuses = (await Promise.all(statements)).map((r) => r.status);
    expect(statuses.every((s) => s === 202)).toBe(true);
    const over = await api.post(
      "/v1/observations",
      observationBody(uuid(), T0, { variant: { key: "VX", attributes: null } }),
      IP,
    );
    expect(over.status).toBe(429);
  });
});
