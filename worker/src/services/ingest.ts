import type { ObservationRequest } from "@neto/shared";

import { NetOrigin } from "../adapters/net-origin.ts";
import type { Deps } from "../deps.ts";
import { checkRateLimit } from "./rate-limit.ts";

export const MAX_CLOCK_SKEW_MS = 10 * 60_000;
export const DUPLICATE_WINDOW_MS = 6 * 3_600_000;

export type IngestResult =
  | { kind: "accepted"; observationId: string }
  | { kind: "duplicate" }
  | { kind: "rate_limited"; retryAfterSeconds: number }
  | { kind: "invalid"; message: string };

/**
 * Ingesta de una observación ya validada por esquema (FR-006, FR-011, FR-012d). Solo inserta y marca
 * la variante como sucia; la corroboración ocurre en el recálculo programado (R10).
 */
export async function ingestObservation(
  deps: Deps,
  request: ObservationRequest,
  ip: string,
): Promise<IngestResult> {
  const now = deps.clock.now();
  // La hora que cuenta es la de recepción; la del cliente solo detecta relojes manipulados (R12).
  if (Math.abs(request.clientObservedAt - now) > MAX_CLOCK_SKEW_MS) {
    return {
      kind: "invalid",
      message: "clientObservedAt difiere más de 10 minutos de la hora del servidor",
    };
  }
  const netGroup = await new NetOrigin(deps.env.DB).groupFor(ip, now);
  const limit = await checkRateLimit(deps.env.DB, request.installationId, netGroup, now);
  if (limit.limited) return { kind: "rate_limited", retryAfterSeconds: limit.retryAfterSeconds };

  const productId = await deps.repo.upsertProduct(request.product, now);
  const variantId = await deps.repo.upsertVariant(
    productId,
    request.variant.key,
    request.variant.attributes,
  );
  if (
    await deps.repo.hasRecentDuplicate(
      request.installationId,
      variantId,
      request.price.minor,
      now - DUPLICATE_WINDOW_MS,
    )
  ) {
    return { kind: "duplicate" };
  }
  await deps.repo.ensureInstallation(request.installationId, now);
  const observationId = deps.ids.next();
  await deps.repo.insertObservation({
    id: observationId,
    variantId,
    netGroup,
    observedAt: now,
    request,
  });
  return { kind: "accepted", observationId };
}
