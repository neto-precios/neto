import { Hono } from "hono";
import { cors } from "hono/cors";
import { type DepsFactory, defaultDeps } from "./deps.ts";
import type { Env } from "./env.ts";
import { errorResponse } from "./http.ts";
import { adminRoutes } from "./routes/admin.ts";
import { historyRoutes } from "./routes/history.ts";
import { latestRoutes } from "./routes/latest.ts";
import { observationRoutes } from "./routes/observations.ts";
import { telemetryRoutes } from "./routes/telemetry.ts";
import { runScheduled } from "./scheduled.ts";

export type AppEnv = { Bindings: Env; Variables: { deps: import("./deps.ts").Deps } };

const allowedOrigins = (env: Env): string[] =>
  env.ALLOWED_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

/**
 * Un origen exacto o un comodín por esquema (`moz-extension://*`): Firefox asigna un UUID de origen
 * distinto a cada instalación, así que no se puede enumerar. La API es pública y sin cookies.
 */
function isAllowedOrigin(origin: string, allowed: string[]): boolean {
  return allowed.some((entry) =>
    entry.endsWith("://*")
      ? origin.startsWith(entry.slice(0, -1)) && origin.length > entry.length - 1
      : entry === origin,
  );
}

export function createApp(makeDeps: DepsFactory = defaultDeps) {
  const app = new Hono<AppEnv>();

  app.use("*", async (c, next) => {
    c.set("deps", makeDeps(c.env));
    await next();
  });

  app.use(
    "/v1/*",
    cors({
      origin: (origin, c) =>
        isAllowedOrigin(origin, allowedOrigins(c.env as Env)) ? origin : null,
      allowMethods: ["GET", "POST"],
      allowHeaders: ["Content-Type"],
      maxAge: 86400,
    }),
  );

  app.route("/v1/history", historyRoutes);
  app.route("/v1/observations", observationRoutes);
  app.route("/v1/variants/latest", latestRoutes);
  app.route("/v1/extraction-failures", telemetryRoutes);
  app.route("/admin", adminRoutes);

  app.notFound((c) => errorResponse(c, 404, "not_found", "Ruta no encontrada"));
  app.onError((error, c) => {
    console.error(
      JSON.stringify({ event: "unhandled_error", path: c.req.path, message: error.message }),
    );
    return errorResponse(c, 500, "internal_error", "Error interno");
  });

  return app;
}

const app = createApp();

export default {
  fetch: app.fetch,
  scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): void {
    ctx.waitUntil(runScheduled(controller.cron, defaultDeps(env)));
  },
} satisfies ExportedHandler<Env>;
