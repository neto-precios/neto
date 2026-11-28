import * as v from "valibot";
import type { Logger } from "../log.ts";
import { createSerialQueue } from "./serial.ts";
import type { KeyValueStorage } from "./storage.ts";

export const SETTINGS_KEY = "settings";
export const SETTINGS_SCHEMA_VERSION = 1;

const SettingsSchema = v.strictObject({
  contributionEnabled: v.boolean(),
  noticeShownAt: v.nullable(v.number()),
  installationId: v.pipe(v.string(), v.uuid()),
  schemaVersion: v.literal(SETTINGS_SCHEMA_VERSION),
});
export type Settings = v.InferOutput<typeof SettingsSchema>;

// Versión 0: ajustes guardados antes de existir `schemaVersion`; todos los campos opcionales.
const SettingsV0Schema = v.object({
  contributionEnabled: v.optional(v.boolean()),
  noticeShownAt: v.optional(v.nullable(v.number())),
  installationId: v.optional(v.pipe(v.string(), v.uuid())),
});

export interface SettingsStoreDeps {
  storage: KeyValueStorage;
  logger: Logger;
  newInstallationId: () => string;
}

export interface SettingsStore {
  get(): Promise<Settings>;
  update(
    changes: Partial<Pick<Settings, "contributionEnabled" | "noticeShownAt">>,
  ): Promise<Settings>;
}

export function createSettingsStore(deps: SettingsStoreDeps): SettingsStore {
  const defaults = (): Settings => ({
    contributionEnabled: true,
    noticeShownAt: null,
    installationId: deps.newInstallationId(),
    schemaVersion: SETTINGS_SCHEMA_VERSION,
  });

  function migrate(stored: unknown): Settings | null {
    const current = v.safeParse(SettingsSchema, stored);
    if (current.success) return current.output;
    const isUnversioned =
      typeof stored === "object" && stored !== null && !("schemaVersion" in stored);
    const legacy = isUnversioned ? v.safeParse(SettingsV0Schema, stored) : null;
    if (!legacy?.success) return null;
    const base = defaults();
    return {
      ...base,
      contributionEnabled: legacy.output.contributionEnabled ?? base.contributionEnabled,
      noticeShownAt: legacy.output.noticeShownAt ?? null,
      installationId: legacy.output.installationId ?? base.installationId,
    };
  }

  // `get` y `update` pasan por la cola: en el primer arranque, lecturas simultáneas no pueden
  // generar y guardar cada una un ID de instalación distinto.
  const serial = createSerialQueue();

  async function load(): Promise<Settings> {
    const stored = (await deps.storage.get(SETTINGS_KEY))[SETTINGS_KEY];
    if (v.is(SettingsSchema, stored)) return stored;
    let settings = migrate(stored);
    if (!settings) {
      if (stored !== undefined) deps.logger.warn("settings_invalid", { storedType: typeof stored });
      settings = defaults();
    }
    await deps.storage.set({ [SETTINGS_KEY]: settings });
    return settings;
  }

  const get = (): Promise<Settings> => serial(load);

  const update = (changes: Partial<Pick<Settings, "contributionEnabled" | "noticeShownAt">>) =>
    serial(async () => {
      const next = { ...(await load()), ...changes };
      await deps.storage.set({ [SETTINGS_KEY]: next });
      return next;
    });

  return { get, update };
}
