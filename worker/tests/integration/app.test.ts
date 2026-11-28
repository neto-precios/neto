import {
  createExecutionContext,
  createScheduledController,
  env,
  waitOnExecutionContext,
} from "cloudflare:test";
import { describe, expect, it } from "vitest";
import worker, { createApp } from "../../src/index.ts";

const ORIGIN = "chrome-extension://test-extension-id";

describe("app", () => {
  it("responde 404 con el formato de error común", async () => {
    const response = await createApp().request("/v1/nope", {}, env);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: { code: "not_found", message: "Ruta no encontrada" },
    });
  });

  it("permite CORS solo a los orígenes configurados en /v1/*", async () => {
    const preflight = (origin: string) =>
      createApp().request(
        "/v1/history",
        { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" } },
        env,
      );
    const allowed = await preflight(ORIGIN);
    const denied = await preflight("https://evil.example");
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
    expect(denied.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("acepta comodines por esquema: Firefox da un moz-extension://<uuid> distinto por instalación", async () => {
    const wildcardEnv = { ...env, ALLOWED_ORIGINS: `${ORIGIN}, moz-extension://*` };
    const preflight = (origin: string) =>
      createApp().request(
        "/v1/history",
        { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" } },
        wildcardEnv,
      );
    const firefox = "moz-extension://0b6f6c1e-2d4a-4a8e-9f00-123456789abc";
    expect((await preflight(firefox)).headers.get("Access-Control-Allow-Origin")).toBe(firefox);
    expect((await preflight(ORIGIN)).headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
    for (const denied of [
      "chrome-extension://otra",
      "https://moz-extension.evil",
      "moz-extension:",
    ])
      expect((await preflight(denied)).headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("convierte excepciones no controladas en 500 internal_error", async () => {
    const app = createApp();
    app.get("/v1/boom", () => {
      throw new Error("boom");
    });
    const response = await app.request("/v1/boom", {}, env);
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ error: { code: "internal_error" } });
  });
});

describe("scheduled", () => {
  it.each(["* * * * *", "0 * * * *", "0 3 * * *"])("despacha la expresión %s", async (cron) => {
    const ctx = createExecutionContext();
    worker.scheduled(createScheduledController({ cron, scheduledTime: 0 }), env, ctx);
    await expect(waitOnExecutionContext(ctx)).resolves.toBeUndefined();
  });
});
