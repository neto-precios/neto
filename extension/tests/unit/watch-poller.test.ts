import type { LatestResponse } from "@neto/shared";
import { describe, expect, it, vi } from "vitest";
import {
  ensurePollAlarm,
  onNotificationClicked,
  POLL_ALARM,
  POLL_PERIOD_MINUTES,
  pollWatches,
} from "../../src/background/watch-poller.ts";
import { createWatchStore } from "../../src/background/watches.ts";
import {
  FakeAlarms,
  FakeClock,
  FakeNotifications,
  FakeStorage,
  MemoryLogger,
} from "../support/fake-browser.ts";

const NOW = Date.UTC(2026, 10, 28);
const id = (n: number) => `MLM:catalog:MLM${n}:default`;

async function setup(count: number, target: number | null = 500000) {
  const storage = new FakeStorage();
  const clock = new FakeClock(NOW);
  const logger = new MemoryLogger();
  const watches = createWatchStore({ storage, logger, clock });
  for (let n = 1; n <= count; n++) {
    await watches.add({
      variantId: id(n),
      productUrl: `https://www.mercadolibre.com.mx/x/p/MLM${n}`,
      title: `Producto ${n}`,
      attributesLabel: n === 1 ? "Azul" : null,
      currency: "MXN",
      targetPriceMinor: target,
    });
  }
  const notifications = new FakeNotifications();
  const latestFor = (minor: number) =>
    vi.fn(
      async (variantIds: string[]): Promise<LatestResponse> => ({
        variants: variantIds.map((variantId) => ({
          variantId,
          latest: {
            price: { minor, currency: "MXN" },
            at: NOW - 1000,
            support: "corroborated" as const,
          },
          previous: null,
        })),
      }),
    );
  return { watches, notifications, clock, logger, latestFor };
}

describe("sondeo de seguimientos", () => {
  it("pide los últimos precios en lotes de 50 sin ID de instalación", async () => {
    const { watches, notifications, clock, logger, latestFor } = await setup(120);
    const getLatest = latestFor(600000);
    await pollWatches({ watches, getLatest, notifications, clock, logger });
    expect(getLatest.mock.calls.map(([ids]) => ids.length)).toEqual([50, 50, 20]);
    expect(JSON.stringify(getLatest.mock.calls)).not.toMatch(/installation/i);
  });

  it("actualiza el último precio conocido", async () => {
    const { watches, notifications, clock, logger, latestFor } = await setup(1);
    await pollWatches({ watches, getLatest: latestFor(600000), notifications, clock, logger });
    expect(await watches.get(id(1))).toMatchObject({
      lastKnownPriceMinor: 600000,
      lastKnownAt: NOW - 1000,
    });
    expect(notifications.shown).toEqual([]);
  });

  it("notifica una sola vez por precio y lo recuerda", async () => {
    const { watches, notifications, clock, logger, latestFor } = await setup(1);
    const getLatest = latestFor(499900);
    await pollWatches({ watches, getLatest, notifications, clock, logger });
    await pollWatches({ watches, getLatest, notifications, clock, logger });
    expect(notifications.shown).toEqual([
      {
        id: `neto-watch:${id(1)}`,
        title: "Bajó de precio: Producto 1 (Azul)",
        message: "Ahora cuesta $4,999 (tu objetivo: $5,000)",
      },
    ]);
    expect(await watches.get(id(1))).toMatchObject({ lastNotifiedPriceMinor: 499900 });
  });

  it("un fallo del servicio se registra y no interrumpe el resto de lotes", async () => {
    const { watches, notifications, clock, logger } = await setup(60);
    const getLatest = vi
      .fn()
      .mockRejectedValueOnce(new Error("Failed to fetch"))
      .mockResolvedValueOnce({ variants: [] });
    await pollWatches({ watches, getLatest, notifications, clock, logger });
    expect(getLatest).toHaveBeenCalledTimes(2);
    expect(logger.events()).toContain("watch_poll_failed");
  });

  it("al hacer clic en la notificación se abre la página del producto", async () => {
    const { watches } = await setup(1);
    const openTab = vi.fn(async () => undefined);
    await onNotificationClicked(`neto-watch:${id(1)}`, { watches, openTab });
    expect(openTab).toHaveBeenCalledWith("https://www.mercadolibre.com.mx/x/p/MLM1");
    await onNotificationClicked("otra-extension", { watches, openTab });
    expect(openTab).toHaveBeenCalledTimes(1);
  });
});

describe("alarma de sondeo", () => {
  it("se crea si falta y no se recrea en arranques posteriores (no reinicia la cuenta)", async () => {
    const alarms = new FakeAlarms();
    await ensurePollAlarm(alarms);
    await ensurePollAlarm(alarms);
    await ensurePollAlarm(alarms);
    expect(alarms.createCalls).toBe(1);
    expect(alarms.created.get(POLL_ALARM)).toEqual({ periodInMinutes: POLL_PERIOD_MINUTES });
  });

  it("se recrea si existe con otro periodo", async () => {
    const alarms = new FakeAlarms();
    await alarms.create(POLL_ALARM, { periodInMinutes: 5 });
    await ensurePollAlarm(alarms);
    expect(alarms.created.get(POLL_ALARM)).toEqual({ periodInMinutes: POLL_PERIOD_MINUTES });
  });
});
