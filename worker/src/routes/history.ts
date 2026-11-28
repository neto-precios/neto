import {
  buildLevels90d,
  HistoryQuerySchema,
  type HistoryResponse,
  isConfirmed,
  SITE_CURRENCY,
} from "@neto/shared";
import { Hono } from "hono";
import type { StoredHistory } from "../adapters/d1-repository.ts";
import { productIdOf, variantIdOf } from "../adapters/d1-repository.ts";
import { parseValue, runInBackground } from "../http.ts";
import type { AppEnv } from "../index.ts";

const CACHE_SECONDS = 60;
const CACHE_HEADERS = { "Cache-Control": `public, max-age=${CACHE_SECONDS}` };

export const historyRoutes = new Hono<AppEnv>();

historyRoutes.get("/", async (c) => {
  const parsed = parseValue(c, HistoryQuerySchema, c.req.query());
  if (!parsed.ok) return parsed.response;
  const query = parsed.value;
  const { repo, clock } = c.get("deps");
  const variantId = variantIdOf(productIdOf(query), query.variantKey);

  // La versión de la variante forma parte de la clave: cada recálculo invalida la caché (R16).
  const version = await repo.variantVersion(variantId);
  const cacheKey = new Request(
    `https://history.cache/${encodeURIComponent(variantId)}/v${version ?? "none"}`,
  );
  const cached = await caches.default.match(cacheKey);
  if (cached) return cached;

  const stored = version === null ? null : await repo.readHistory(variantId);
  const body = composeHistory(variantId, SITE_CURRENCY[query.siteId], stored, clock.now());
  const response = new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json", ...CACHE_HEADERS },
  });
  await runInBackground(c, caches.default.put(cacheKey, response.clone()));
  return response;
});

function composeHistory(
  variantId: string,
  currency: string,
  stored: StoredHistory | null,
  now: number,
): HistoryResponse {
  const points = stored?.points ?? [];
  const confirmed = points.filter(isConfirmed);
  const last = stored?.lastCorroboratedMinor && stored.lastCorroboratedAt !== null ? stored : null;
  return {
    variantId,
    currency,
    firstObservedAt: confirmed.length ? Math.min(...confirmed.map((p) => p.firstSeenAt)) : null,
    points,
    levels90d: buildLevels90d(points, now),
    lastCorroborated: last
      ? {
          price: { minor: last.lastCorroboratedMinor as number, currency },
          at: last.lastCorroboratedAt as number,
        }
      : null,
    generatedAt: now,
  };
}
