import { ExcludeInstallationRequestSchema, RestoreInstallationRequestSchema } from "@neto/shared";
import { Hono } from "hono";
import * as v from "valibot";
import { AdminStore } from "../adapters/d1-admin.ts";
import { errorResponse, parseJsonBody, parseValue } from "../http.ts";
import type { AppEnv } from "../index.ts";

export const adminRoutes = new Hono<AppEnv>();

/** Comparación en tiempo constante para no filtrar el token por tiempos de respuesta. */
export function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

adminRoutes.use("*", async (c, next) => {
  const token = c.get("deps").env.ADMIN_TOKEN;
  const header = c.req.header("Authorization") ?? "";
  if (!token || !timingSafeEqual(header, `Bearer ${token}`)) {
    return errorResponse(c, 401, "unauthorized", "Token de administración ausente o inválido");
  }
  await next();
});

adminRoutes.post("/installations/:id/exclude", async (c) => {
  const parsed = await parseJsonBody(c, ExcludeInstallationRequestSchema);
  if (!parsed.ok) return parsed.response;
  const { env, clock, repo } = c.get("deps");
  const id = c.req.param("id");
  if (!(await new AdminStore(env.DB).exclude(id, parsed.value.reason, clock.now()))) {
    return errorResponse(c, 404, "not_found", "Instalación desconocida");
  }
  await repo.markInstallationVariantsDirty(id);
  return c.json({ ok: true });
});

adminRoutes.post("/installations/:id/restore", async (c) => {
  const parsed = await parseJsonBody(c, RestoreInstallationRequestSchema);
  if (!parsed.ok) return parsed.response;
  const { env, clock, repo } = c.get("deps");
  const id = c.req.param("id");
  if (!(await new AdminStore(env.DB).restore(id, clock.now()))) {
    return errorResponse(c, 404, "not_found", "Instalación desconocida");
  }
  await repo.markInstallationVariantsDirty(id);
  return c.json({ ok: true });
});

const DaysQuerySchema = v.object({
  days: v.optional(
    v.pipe(v.string(), v.toNumber(), v.integer(), v.minValue(1), v.maxValue(90)),
    "7",
  ),
});

adminRoutes.get("/extraction-failures", async (c) => {
  const parsed = parseValue(c, DaysQuerySchema, c.req.query());
  if (!parsed.ok) return parsed.response;
  const { env, clock } = c.get("deps");
  const since = new Date(clock.now() - (parsed.value.days - 1) * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return c.json({ failures: await new AdminStore(env.DB).extractionFailuresSince(since) });
});
