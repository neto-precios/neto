import type { Support } from "../contracts/api.ts";
import type { Money } from "./money.ts";

// Avisos de bajada de precio (FR-016…FR-018, R17). Solo con precios corroborados o verificados y
// una sola vez por precio.

export type AlertDecision = { notify: false } | { notify: true; price: Money };

export interface AlertWatch {
  targetPriceMinor: number | null;
  lastNotifiedPriceMinor: number | null;
}

export function decideAlert(
  watch: AlertWatch,
  latest: { price: Money; support: Support } | null,
  previous: Money | null,
): AlertDecision {
  if (!latest || latest.support === "unconfirmed") return { notify: false };
  if (latest.price.minor === watch.lastNotifiedPriceMinor) return { notify: false };
  const reached =
    watch.targetPriceMinor !== null
      ? latest.price.minor <= watch.targetPriceMinor
      : previous !== null &&
        previous.currency === latest.price.currency &&
        latest.price.minor < previous.minor;
  return reached ? { notify: true, price: latest.price } : { notify: false };
}
