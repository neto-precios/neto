import type { PageExtractionOk } from "@neto/shared";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../src/background/api-client.ts";
import { createObservationHandlers } from "../../src/background/observations.ts";
import { createSettingsStore } from "../../src/background/settings.ts";
import { FakeClock, FakeStorage, HOUR, MemoryLogger } from "../support/fake-browser.ts";

const UUID = "7d3c2b1a-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const NOW = Date.UTC(2026, 10, 28, 12);

const extraction: PageExtractionOk = {
  ok: true,
  product: {
    siteId: "MLM",
    kind: "catalog",
    mlId: "MLM47104346",
    linkedItemId: "MLM2730689123",
    linkedCatalogId: null,
  },
  variant: { key: "MLM51032045", attributes: { Color: "Graphite" } },
  price: { minor: 709900, currency: "MXN" },
  context: {
    title: "Samsung Galaxy A56",
    sellerId: "3129505507",
    advertisedPrevious: { minor: 999900, currency: "MXN" },
    discountLabel: "29% OFF",
    availability: "in_stock",
  },
  sourcesAgreeing: ["json_ld", "embedded_state", "dom"],
};

async function setup(opts: { noticeShown?: boolean; enabled?: boolean; status?: number } = {}) {
  const storage = new FakeStorage();
  const logger = new MemoryLogger();
  const clock = new FakeClock(NOW);
  const settings = createSettingsStore({ storage, logger, newInstallationId: () => UUID });
  await settings.update({
    noticeShownAt: opts.noticeShown === false ? null : NOW - 1000,
    contributionEnabled: opts.enabled ?? true,
  });
  const api = {
    postObservation: vi.fn(async () => (opts.status ?? 202) as 202 | 200 | 429),
    postExtractionFailure: vi.fn(async () => undefined),
  };
  const handlers = createObservationHandlers({
    settings,
    api,
    storage,
    logger,
    clock,
    extensionVersion: "0.1.0",
  });
  return { handlers, api, clock, logger };
}

const submit = { type: "observation.submit" as const, payload: extraction };

describe("observation.submit", () => {
  it("no envía nada mientras el aviso de primer uso no se ha mostrado", async () => {
    const { handlers, api } = await setup({ noticeShown: false });
    expect(await handlers["observation.submit"](submit)).toEqual({
      result: "skipped_notice_pending",
    });
    expect(api.postObservation).not.toHaveBeenCalled();
  });

  it("no envía nada con la contribución desactivada", async () => {
    const { handlers, api } = await setup({ enabled: false });
    expect(await handlers["observation.submit"](submit)).toEqual({ result: "skipped_disabled" });
    expect(api.postObservation).not.toHaveBeenCalled();
  });

  it("el background añade installationId, clientObservedAt y versiones", async () => {
    const { handlers, api } = await setup();
    expect(await handlers["observation.submit"](submit)).toEqual({ result: "sent" });
    expect(api.postObservation).toHaveBeenCalledWith({
      installationId: UUID,
      clientObservedAt: NOW,
      product: extraction.product,
      variant: extraction.variant,
      price: extraction.price,
      context: extraction.context,
      parserVersion: "1.0.0",
      extensionVersion: "0.1.0",
    });
  });

  it.each([
    [200, "duplicate"],
    [429, "rate_limited"],
  ])("HTTP %i → %s", async (status, result) => {
    const { handlers } = await setup({ status });
    expect(await handlers["observation.submit"](submit)).toEqual({ result });
  });

  it("un error de red → failed y se registra", async () => {
    const { handlers, api, logger } = await setup();
    api.postObservation.mockRejectedValueOnce(
      new ApiError("unavailable", "postObservation", null, "Failed to fetch"),
    );
    expect(await handlers["observation.submit"](submit)).toEqual({ result: "failed" });
    expect(logger.events()).toContain("observation_failed");
  });
});

describe("extraction.failed", () => {
  const failed = (reason: string, pageKind: string | null = "item") =>
    ({ type: "extraction.failed", payload: { reason, pageKind } }) as never;

  it("envía el fallo anónimo y limita a 1 por motivo y hora", async () => {
    const { handlers, api, clock } = await setup();
    expect(await handlers["extraction.failed"](failed("price_sources_disagree"))).toEqual({
      result: "sent",
    });
    expect(api.postExtractionFailure).toHaveBeenCalledWith({
      siteId: "MLM",
      pageKind: "item",
      reason: "price_sources_disagree",
      parserVersion: "1.0.0",
      extensionVersion: "0.1.0",
    });
    expect(await handlers["extraction.failed"](failed("price_sources_disagree"))).toEqual({
      result: "throttled",
    });
    expect(await handlers["extraction.failed"](failed("price_missing"))).toEqual({
      result: "sent",
    });
    clock.advance(HOUR);
    expect(await handlers["extraction.failed"](failed("price_sources_disagree"))).toEqual({
      result: "sent",
    });
    expect(api.postExtractionFailure).toHaveBeenCalledTimes(3);
  });

  it.each(["not_product_page", "out_of_stock"])("no reporta %s", async (reason) => {
    const { handlers, api } = await setup();
    expect(await handlers["extraction.failed"](failed(reason))).toEqual({ result: "skipped" });
    expect(api.postExtractionFailure).not.toHaveBeenCalled();
  });

  it("sin tipo de página usa unknown", async () => {
    const { handlers, api } = await setup();
    await handlers["extraction.failed"](failed("parse_error", null));
    expect(api.postExtractionFailure).toHaveBeenCalledWith(
      expect.objectContaining({ pageKind: "unknown" }),
    );
  });

  it("respeta la contribución desactivada también para la telemetría", async () => {
    const { handlers, api } = await setup({ enabled: false });
    expect(await handlers["extraction.failed"](failed("price_missing"))).toEqual({
      result: "skipped",
    });
    expect(api.postExtractionFailure).not.toHaveBeenCalled();
  });
});
