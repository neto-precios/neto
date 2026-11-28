import { ExtractionFailureRequestSchema } from "@neto/shared";
import { Hono } from "hono";
import { normalizeIp } from "../adapters/net-origin.ts";
import { AdminStore } from "../adapters/d1-admin.ts";
import { errorResponse, parseJsonBody } from "../http.ts";
import type { AppEnv } from "../index.ts";
import { clientIp } from "./observations.ts";

export const telemetryRoutes = new Hono<AppEnv>();

export const FAILURES_PER_NET_PER_HOUR = 60;
const HOUR_MS = 3_600_000;

// Límite por red en memoria del isolate: aproximado (cada isolate cuenta por separado) pero sin
// guardar nada que identifique la red. La extensión ya limita a 1 envío por motivo y hora (R20).
const recentByNet = new Map<string, number[]>();

function overLimit(net: string, now: number): boolean {
  const recent = (recentByNet.get(net) ?? []).filter((t) => t > now - HOUR_MS);
  recent.push(now);
  recentByNet.set(net, recent);
  return recent.length > FAILURES_PER_NET_PER_HOUR;
}

telemetryRoutes.post("/", async (c) => {
  const parsed = await parseJsonBody(c, ExtractionFailureRequestSchema);
  if (!parsed.ok) return parsed.response;
  const { clock, env } = c.get("deps");
  const now = clock.now();
  if (overLimit(normalizeIp(clientIp(c.req.raw.headers)), now)) {
    return errorResponse(c, 429, "rate_limited", "Demasiados reportes desde esta red");
  }
  await new AdminStore(env.DB).incrementExtractionFailure(
    parsed.value,
    new Date(now).toISOString().slice(0, 10),
  );
  return c.body(null, 204);
});
