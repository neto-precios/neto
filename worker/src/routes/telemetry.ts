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

/**
 * Límite por red en memoria del isolate: aproximado (cada isolate cuenta por separado) pero sin
 * guardar nada que identifique la red. La extensión ya limita a 1 envío por motivo y hora (R20).
 * La memoria está acotada: se purgan las redes sin envíos en la ventana (como mucho una vez por
 * ventana, o antes si se llega al tope) y, si aun así se llega a `maxNets`, se descarta la red con
 * el envío más antiguo. Cada red guarda a lo sumo `limit + 1` marcas de tiempo.
 */
export class NetLimiter {
  private readonly recent = new Map<string, number[]>();
  private lastPrune = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly maxNets: number,
  ) {}

  get size(): number {
    return this.recent.size;
  }

  /** Registra un envío y dice si la red supera el límite. */
  hit(net: string, now: number): boolean {
    if (now - this.lastPrune >= this.windowMs) this.prune(now);
    const cutoff = now - this.windowMs;
    const recent = (this.recent.get(net) ?? []).filter((t) => t > cutoff);
    recent.push(now);
    if (recent.length > this.limit + 1) recent.splice(0, recent.length - this.limit - 1);
    // Reinsertar mantiene el Map ordenado de la red menos a la más recientemente vista.
    this.recent.delete(net);
    if (this.recent.size >= this.maxNets) {
      this.prune(now);
      while (this.recent.size >= this.maxNets) {
        const oldest = this.recent.keys().next().value;
        if (oldest === undefined) break;
        this.recent.delete(oldest);
      }
    }
    this.recent.set(net, recent);
    return recent.length > this.limit;
  }

  private prune(now: number): void {
    const cutoff = now - this.windowMs;
    for (const [net, times] of this.recent) {
      if ((times.at(-1) ?? 0) <= cutoff) this.recent.delete(net);
    }
    this.lastPrune = now;
  }
}

export const MAX_TRACKED_NETS = 10_000;
const limiter = new NetLimiter(FAILURES_PER_NET_PER_HOUR, HOUR_MS, MAX_TRACKED_NETS);

telemetryRoutes.post("/", async (c) => {
  const parsed = await parseJsonBody(c, ExtractionFailureRequestSchema);
  if (!parsed.ok) return parsed.response;
  const { clock, env } = c.get("deps");
  const now = clock.now();
  if (limiter.hit(normalizeIp(clientIp(c.req.raw.headers)), now)) {
    return errorResponse(c, 429, "rate_limited", "Demasiados reportes desde esta red");
  }
  await new AdminStore(env.DB).incrementExtractionFailure(
    parsed.value,
    new Date(now).toISOString().slice(0, 10),
  );
  return c.body(null, 204);
});
