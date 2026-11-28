import { computeStats, type HistoryResponse } from "@neto/shared";
import { recomputeDirtyVariants } from "../../src/services/recompute.ts";
import { observationBody, type testApp } from "../support.ts";

export type Api = ReturnType<typeof testApp>;

export async function submitPrice(
  api: Api,
  installation: string,
  ip: string,
  minor: number,
  variantKey = "MLM51032045",
) {
  const body = observationBody(installation, api.deps.clock.now(), {
    variant: { key: variantKey, attributes: null },
    price: { minor, currency: "MXN" },
    context: { ...observationBody(installation, 0).context, advertisedPrevious: null },
  });
  return api.post("/v1/observations", body, { "CF-Connecting-IP": ip });
}

export async function history(api: Api, variantKey = "MLM51032045"): Promise<HistoryResponse> {
  await recomputeDirtyVariants(api.deps);
  const query = `siteId=MLM&kind=catalog&mlId=MLM47104346&variantKey=${variantKey}`;
  return (await (await api.get(`/v1/history?${query}`)).json()) as HistoryResponse;
}

export const statsOf = (h: HistoryResponse, now: number) => computeStats(h.points, "all", now);
