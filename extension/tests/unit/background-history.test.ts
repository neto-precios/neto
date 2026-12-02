import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/background/api-client.ts";
import { createHistoryHandler } from "../../src/background/history.ts";
import { MemoryLogger } from "../support/fake-browser.ts";
import { history } from "../support/history.ts";

const message = {
  type: "history.get" as const,
  payload: {
    product: {
      siteId: "MLM" as const,
      kind: "catalog" as const,
      mlId: "MLM1",
      linkedItemId: null,
      linkedCatalogId: null,
    },
    variantKey: "default",
  },
};

describe("history.get", () => {
  it("devuelve el historial del servicio", async () => {
    const handler = createHistoryHandler(
      { getHistory: async () => history([]) },
      new MemoryLogger(),
    );
    expect(await handler(message)).toEqual({ ok: true, history: history([]) });
  });

  it.each([
    new ApiError("unavailable", "getHistory", null, "Failed to fetch"),
    new ApiError("invalid_response", "getHistory", 200, "points"),
    new Error("otro"),
  ])("convierte %s en unavailable y lo registra", async (error) => {
    const logger = new MemoryLogger();
    const handler = createHistoryHandler(
      {
        getHistory: async () => {
          throw error;
        },
      },
      logger,
    );
    expect(await handler(message)).toEqual({ ok: false, error: "unavailable" });
    expect(logger.events()).toEqual(["history_unavailable"]);
  });
});
