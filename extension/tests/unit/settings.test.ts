import { describe, expect, it } from "vitest";
import {
  createSettingsStore,
  SETTINGS_KEY,
  SETTINGS_SCHEMA_VERSION,
} from "../../src/background/settings.ts";
import { FakeStorage, MemoryLogger } from "../support/fake-browser.ts";

const UUID = "7d3c2b1a-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

function setup() {
  const storage = new FakeStorage();
  const logger = new MemoryLogger();
  const store = createSettingsStore({ storage, logger, newInstallationId: () => UUID });
  return { storage, logger, store };
}

describe("settings", () => {
  it("devuelve valores por defecto la primera vez y los guarda", async () => {
    const { storage, store } = setup();
    const settings = await store.get();
    expect(settings).toEqual({
      contributionEnabled: true,
      noticeShownAt: null,
      installationId: UUID,
      schemaVersion: SETTINGS_SCHEMA_VERSION,
    });
    expect(storage.data.get(SETTINGS_KEY)).toEqual(settings);
  });

  it("conserva el ID de instalación entre lecturas", async () => {
    const { storage, logger } = setup();
    let calls = 0;
    const store = createSettingsStore({
      storage,
      logger,
      newInstallationId: () => `${UUID.slice(0, -1)}${++calls}`,
    });
    const first = await store.get();
    const second = await store.get();
    expect(second.installationId).toBe(first.installationId);
    expect(calls).toBe(1);
  });

  it("actualiza campos con update", async () => {
    const { store } = setup();
    await store.update({ contributionEnabled: false, noticeShownAt: 123 });
    expect(await store.get()).toMatchObject({ contributionEnabled: false, noticeShownAt: 123 });
  });

  it("migra datos de una versión anterior sin perder lo elegido", async () => {
    const { storage, store } = setup();
    // Versión 0: guardada antes de existir schemaVersion.
    storage.data.set(SETTINGS_KEY, { contributionEnabled: false, installationId: UUID });
    expect(await store.get()).toEqual({
      contributionEnabled: false,
      noticeShownAt: null,
      installationId: UUID,
      schemaVersion: SETTINGS_SCHEMA_VERSION,
    });
    expect(storage.data.get(SETTINGS_KEY)).toMatchObject({
      schemaVersion: SETTINGS_SCHEMA_VERSION,
    });
  });

  it.each([
    ["un texto", "corrupt"],
    [
      "tipos incorrectos",
      { contributionEnabled: "yes", noticeShownAt: null, installationId: UUID, schemaVersion: 1 },
    ],
    ["versión futura", { schemaVersion: 99 }],
  ])("ante %s usa valores por defecto y registra el problema", async (_, stored) => {
    const { storage, logger, store } = setup();
    storage.data.set(SETTINGS_KEY, stored);
    expect(await store.get()).toMatchObject({ contributionEnabled: true, noticeShownAt: null });
    expect(logger.events()).toContain("settings_invalid");
    const entry = logger.entries.find((e) => e.event === "settings_invalid");
    expect(entry?.level).toBe("warn");
  });

  it("lecturas simultáneas en el primer arranque generan un solo ID de instalación", async () => {
    const { storage, logger } = setup();
    let calls = 0;
    const store = createSettingsStore({
      storage,
      logger,
      newInstallationId: () => `${UUID.slice(0, -1)}${++calls}`,
    });
    const results = await Promise.all([
      store.get(),
      store.get(),
      store.update({ noticeShownAt: 5 }),
    ]);
    expect(calls).toBe(1);
    const ids = new Set(results.map((s) => s.installationId));
    expect(ids.size).toBe(1);
    expect(storage.data.get(SETTINGS_KEY)).toMatchObject({
      installationId: results[0]?.installationId,
      noticeShownAt: 5,
    });
  });
});
