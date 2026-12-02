import { ObservationRequestSchema } from "@neto/shared";
import { Hono } from "hono";
import { errorResponse, parseJsonBody } from "../http.ts";
import type { AppEnv } from "../index.ts";
import { ingestObservation } from "../services/ingest.ts";

export const observationRoutes = new Hono<AppEnv>();

/** IP del cliente según Cloudflare; solo se usa en memoria para el grupo de red (R12). */
export const clientIp = (headers: Headers): string => headers.get("CF-Connecting-IP") ?? "0.0.0.0";

observationRoutes.post("/", async (c) => {
  const parsed = await parseJsonBody(c, ObservationRequestSchema);
  if (!parsed.ok) return parsed.response;
  const result = await ingestObservation(c.get("deps"), parsed.value, clientIp(c.req.raw.headers));
  switch (result.kind) {
    case "accepted":
      return c.json({ result: "accepted", observationId: result.observationId }, 202);
    case "duplicate":
      return c.json({ result: "duplicate" }, 200);
    case "rate_limited":
      c.header("Retry-After", String(result.retryAfterSeconds));
      return errorResponse(c, 429, "rate_limited", "Demasiadas observaciones; inténtalo más tarde");
    case "invalid":
      return errorResponse(c, 400, "invalid_request", result.message);
  }
});
