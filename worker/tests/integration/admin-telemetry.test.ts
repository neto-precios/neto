import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import {
  ADMIN,
  eligibleInstallation,
  observationBody,
  rows,
  T0,
  testApp,
  uuid,
} from "../support.ts";

const failure = {
  siteId: "MLM",
  pageKind: "catalog",
  reason: "price_sources_disagree",
  parserVersion: "1.0.0",
  extensionVersion: "0.1.0",
};

describe("POST /v1/extraction-failures", () => {
  it("204 y contador agregado por día, sin datos de la petición", async () => {
    const api = testApp();
    expect(
      (await api.post("/v1/extraction-failures", failure, { "CF-Connecting-IP": "203.0.113.1" }))
        .status,
    ).toBe(204);
    await api.post("/v1/extraction-failures", failure, { "CF-Connecting-IP": "203.0.113.2" });
    expect(await rows("SELECT day, reason, count FROM extraction_failures")).toEqual([
      { day: "2026-11-01", reason: "price_sources_disagree", count: 2 },
    ]);
  });

  it("400 con un motivo fuera del enumerado", async () => {
    const response = await testApp().post("/v1/extraction-failures", {
      ...failure,
      reason: "boom",
    });
    expect(response.status).toBe(400);
  });

  it("limita los envíos por red", async () => {
    const api = testApp();
    const headers = { "CF-Connecting-IP": "203.0.113.99" };
    let last = 0;
    for (let i = 0; i < 61; i++)
      last = (await api.post("/v1/extraction-failures", failure, headers)).status;
    expect(last).toBe(429);
  });
});

describe("/admin", () => {
  it("401 sin token o con token incorrecto", async () => {
    const api = testApp();
    expect((await api.get("/admin/extraction-failures?days=7")).status).toBe(401);
    expect(
      (
        await api.get("/admin/extraction-failures?days=7", {
          headers: { Authorization: "Bearer nope" },
        })
      ).status,
    ).toBe(401);
  });

  it("exclude cambia el estado y marca sucias las variantes desde la primera observación; restore lo revierte", async () => {
    const api = testApp();
    const installation = await eligibleInstallation();
    await api.post("/v1/observations", observationBody(installation, T0), {
      "CF-Connecting-IP": "203.0.113.1",
    });
    await env.DB.prepare("UPDATE variants SET dirty_since = NULL").run();
    api.deps.clock.advance(3_600_000);

    const excluded = await api.post(
      `/admin/installations/${installation}/exclude`,
      { reason: "campaña" },
      ADMIN,
    );
    expect(excluded.status).toBe(200);
    expect(await rows("SELECT status, eligible, excluded_reason FROM installations")).toEqual([
      { status: "excluded", eligible: 0, excluded_reason: "campaña" },
    ]);
    expect(await rows("SELECT dirty_since FROM variants")).toEqual([{ dirty_since: T0 }]);

    await env.DB.prepare("UPDATE variants SET dirty_since = NULL").run();
    const restored = await api.post(`/admin/installations/${installation}/restore`, {}, ADMIN);
    expect(restored.status).toBe(200);
    expect(await rows("SELECT status, excluded_at, eligible FROM installations")).toEqual([
      { status: "active", excluded_at: null, eligible: 1 },
    ]);
    expect(await rows("SELECT dirty_since FROM variants")).toEqual([{ dirty_since: T0 }]);
  });

  it("404 al excluir una instalación desconocida", async () => {
    const response = await testApp().post(
      `/admin/installations/${uuid()}/exclude`,
      { reason: "x" },
      ADMIN,
    );
    expect(response.status).toBe(404);
  });

  it("GET /admin/extraction-failures devuelve los contadores de los últimos días", async () => {
    const api = testApp();
    await api.post("/v1/extraction-failures", failure, { "CF-Connecting-IP": "203.0.113.1" });
    const response = await api.get("/admin/extraction-failures?days=7", { headers: ADMIN });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      failures: [
        {
          day: "2026-11-01",
          siteId: "MLM",
          pageKind: "catalog",
          reason: "price_sources_disagree",
          parserVersion: "1.0.0",
          extensionVersion: "0.1.0",
          count: 1,
        },
      ],
    });
  });
});
