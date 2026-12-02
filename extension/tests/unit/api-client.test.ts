import { describe, expect, it } from "vitest";
import { ApiError, createApiClient } from "../../src/background/api-client.ts";

const ORIGIN = "https://api.neto.test";
const product = {
  siteId: "MLM",
  kind: "catalog",
  mlId: "MLM000001",
  linkedItemId: null,
  linkedCatalogId: null,
} as const;

const emptyHistory = {
  variantId: "MLM:catalog:MLM000001:default",
  currency: "MXN",
  firstObservedAt: null,
  points: [],
  levels90d: [],
  lastCorroborated: null,
  generatedAt: 1,
};

function fakeFetch(respond: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const fetchFn = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    return respond(url, init);
  };
  return { calls, fetchFn: fetchFn as typeof fetch };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("api-client", () => {
  it("llama a API_ORIGIN con la query del historial y valida la respuesta", async () => {
    const { calls, fetchFn } = fakeFetch(() => json(emptyHistory));
    const client = createApiClient({ fetch: fetchFn, apiOrigin: ORIGIN });
    const history = await client.getHistory(product, "default");
    expect(history).toEqual(emptyHistory);
    expect(calls[0]?.url).toBe(
      `${ORIGIN}/v1/history?siteId=MLM&kind=catalog&mlId=MLM000001&variantKey=default`,
    );
  });

  it("una respuesta que no cumple el esquema es un error con contexto", async () => {
    const { fetchFn } = fakeFetch(() => json({ ...emptyHistory, points: "nope" }));
    const client = createApiClient({ fetch: fetchFn, apiOrigin: ORIGIN });
    const error = await client.getHistory(product, "default").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: "invalid_response", operation: "getHistory", status: 200 });
    expect((error as Error).message).toContain("points");
  });

  it("un estado HTTP de error lleva operación y estado", async () => {
    const { fetchFn } = fakeFetch(() =>
      json({ error: { code: "internal_error", message: "x" } }, 500),
    );
    const client = createApiClient({ fetch: fetchFn, apiOrigin: ORIGIN });
    await expect(client.getHistory(product, "default")).rejects.toMatchObject({
      kind: "http_error",
      operation: "getHistory",
      status: 500,
    });
  });

  it("la red caída es un error unavailable", async () => {
    const { fetchFn } = fakeFetch(() => {
      throw new TypeError("Failed to fetch");
    });
    const client = createApiClient({ fetch: fetchFn, apiOrigin: ORIGIN });
    await expect(client.getHistory(product, "default")).rejects.toMatchObject({
      kind: "unavailable",
      operation: "getHistory",
      status: null,
    });
  });

  it("acepta un origen con barra final", async () => {
    const { calls, fetchFn } = fakeFetch(() => json(emptyHistory));
    await createApiClient({ fetch: fetchFn, apiOrigin: `${ORIGIN}/` }).getHistory(
      product,
      "default",
    );
    expect(calls[0]?.url.startsWith(`${ORIGIN}/v1/`)).toBe(true);
  });
});
