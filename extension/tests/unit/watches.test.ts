import { describe, expect, it } from "vitest";
import { createWatchStore, MAX_WATCHES, WATCHES_KEY } from "../../src/background/watches.ts";
import { FakeClock, FakeStorage, MemoryLogger } from "../support/fake-browser.ts";

const NOW = Date.UTC(2026, 10, 28);
const add = (n: number, target: number | null = null) => ({
  variantId: `MLM:catalog:MLM${n}:default`,
  productUrl: `https://www.mercadolibre.com.mx/x/p/MLM${n}`,
  title: `Producto ${n}`,
  attributesLabel: null,
  currency: "MXN",
  targetPriceMinor: target,
});

function setup() {
  const storage = new FakeStorage();
  const logger = new MemoryLogger();
  return {
    storage,
    logger,
    store: createWatchStore({ storage, logger, clock: new FakeClock(NOW) }),
  };
}

describe("seguimientos", () => {
  it("add guarda el seguimiento con valores iniciales y get lo devuelve", async () => {
    const { store } = setup();
    expect(await store.add(add(1, 500000))).toEqual({ ok: true });
    expect(await store.get("MLM:catalog:MLM1:default")).toEqual({
      ...add(1, 500000),
      lastKnownPriceMinor: null,
      lastKnownAt: null,
      lastNotifiedPriceMinor: null,
      createdAt: NOW,
    });
  });

  it("volver a seguir actualiza el objetivo sin perder el historial del aviso", async () => {
    const { store } = setup();
    await store.add(add(1, 500000));
    await store.update("MLM:catalog:MLM1:default", { lastNotifiedPriceMinor: 499000 });
    await store.add(add(1, 450000));
    expect(await store.get("MLM:catalog:MLM1:default")).toMatchObject({
      targetPriceMinor: 450000,
      lastNotifiedPriceMinor: 499000,
    });
    expect(await store.list()).toHaveLength(1);
  });

  it("remove lo elimina y get devuelve null", async () => {
    const { store } = setup();
    await store.add(add(1));
    await store.remove("MLM:catalog:MLM1:default");
    expect(await store.get("MLM:catalog:MLM1:default")).toBeNull();
  });

  it(`limita a ${MAX_WATCHES} seguimientos`, async () => {
    const { store } = setup();
    for (let i = 1; i <= MAX_WATCHES; i++) expect(await store.add(add(i))).toEqual({ ok: true });
    expect(await store.add(add(MAX_WATCHES + 1))).toEqual({ ok: false, error: "limit_reached" });
    expect(await store.add(add(1, 1))).toEqual({ ok: true }); // actualizar uno existente sí se permite
  });

  it("descarta entradas guardadas que no son válidas y lo registra", async () => {
    const { storage, logger, store } = setup();
    storage.data.set(WATCHES_KEY, {
      good: {
        ...add(1),
        lastKnownPriceMinor: null,
        lastKnownAt: null,
        lastNotifiedPriceMinor: null,
        createdAt: 1,
      },
      bad: { variantId: 3 },
    });
    expect((await store.list()).map((w) => w.variantId)).toEqual(["MLM:catalog:MLM1:default"]);
    expect(logger.events()).toContain("watch_invalid");
  });

  it("las operaciones simultáneas no pierden seguimientos nuevos ni resucitan borrados", async () => {
    const { store } = setup();
    await store.add(add(1));
    await store.add(add(2));
    // Sondeo (update) intercalado con acciones del panel (add/remove).
    await Promise.all([
      store.update("MLM:catalog:MLM1:default", { lastKnownPriceMinor: 100, lastKnownAt: NOW }),
      store.remove("MLM:catalog:MLM1:default"),
      store.update("MLM:catalog:MLM2:default", { lastKnownPriceMinor: 200, lastKnownAt: NOW }),
      store.add(add(3)),
    ]);
    const list = await store.list();
    expect(list.map((w) => w.variantId)).toEqual([
      "MLM:catalog:MLM2:default",
      "MLM:catalog:MLM3:default",
    ]);
    expect(list[0]?.lastKnownPriceMinor).toBe(200);
  });

  it("update no vuelve a crear un seguimiento borrado antes", async () => {
    const { store } = setup();
    await store.add(add(1));
    const removed = store.remove("MLM:catalog:MLM1:default");
    const updated = store.update("MLM:catalog:MLM1:default", { lastKnownPriceMinor: 100 });
    await Promise.all([removed, updated]);
    expect(await store.get("MLM:catalog:MLM1:default")).toBeNull();
  });

  it("un fallo de almacenamiento no bloquea las operaciones siguientes", async () => {
    const { storage, store } = setup();
    const originalSet = storage.set.bind(storage);
    storage.set = async () => {
      throw new Error("quota");
    };
    await expect(store.add(add(1))).rejects.toThrow("quota");
    storage.set = originalSet;
    expect(await store.add(add(2))).toEqual({ ok: true });
    expect((await store.list()).map((w) => w.variantId)).toEqual(["MLM:catalog:MLM2:default"]);
  });
});
