import { LatestRequestSchema } from "@neto/shared";
import { Hono } from "hono";
import { parseJsonBody } from "../http.ts";
import type { AppEnv } from "../index.ts";

export const latestRoutes = new Hono<AppEnv>();

const WINDOW_DAYS = 90;

/** Últimos precios de los seguimientos (FR-017, FR-018). Sin ID de instalación (R17). */
latestRoutes.post("/", async (c) => {
  const parsed = await parseJsonBody(c, LatestRequestSchema);
  if (!parsed.ok) return parsed.response;
  const { repo, clock } = c.get("deps");
  const since = new Date(clock.now() - WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
  return c.json({ variants: await repo.readLatest(parsed.value.variantIds, since) });
});
