import { type Watch, type WatchAddPayload, WatchSchema } from "@neto/shared";
import * as v from "valibot";
import type { Logger } from "../log.ts";
import { createSerialQueue } from "./serial.ts";
import type { KeyValueStorage } from "./storage.ts";

// Seguimientos en `storage.local` (R17: viven en el dispositivo, no en el servicio).
export const WATCHES_KEY = "watches";
export const MAX_WATCHES = 200;

export interface WatchStoreDeps {
  storage: KeyValueStorage;
  logger: Logger;
  clock: { now(): number };
}

export type WatchUpdate = Partial<
  Pick<Watch, "lastKnownPriceMinor" | "lastKnownAt" | "lastNotifiedPriceMinor">
>;

export function createWatchStore(deps: WatchStoreDeps) {
  // Todas las operaciones pasan por la cola: el sondeo horario (`update`) no puede intercalarse
  // con `add`/`remove` del panel y resucitar un seguimiento borrado o perder uno nuevo.
  const serial = createSerialQueue();

  /** Lee y valida; las entradas inválidas (p. ej. de otra versión) se descartan y se registran. */
  async function readAll(): Promise<Record<string, Watch>> {
    const stored = (await deps.storage.get(WATCHES_KEY))[WATCHES_KEY];
    if (typeof stored !== "object" || stored === null) return {};
    const valid: Record<string, Watch> = {};
    for (const [key, value] of Object.entries(stored)) {
      const parsed = v.safeParse(WatchSchema, value);
      if (parsed.success) valid[key] = parsed.output;
      else deps.logger.warn("watch_invalid", { issue: parsed.issues[0]?.message });
    }
    return valid;
  }

  const writeAll = (watches: Record<string, Watch>) => deps.storage.set({ [WATCHES_KEY]: watches });

  const add = (
    payload: WatchAddPayload,
  ): Promise<{ ok: true } | { ok: false; error: "limit_reached" }> =>
    serial(async () => {
      const all = await readAll();
      const existing = all[payload.variantId];
      if (!existing && Object.keys(all).length >= MAX_WATCHES)
        return { ok: false, error: "limit_reached" };
      all[payload.variantId] = {
        lastKnownPriceMinor: null,
        lastKnownAt: null,
        lastNotifiedPriceMinor: null,
        createdAt: deps.clock.now(),
        ...existing,
        ...payload,
      };
      await writeAll(all);
      return { ok: true } as const;
    });

  const remove = (variantId: string): Promise<void> =>
    serial(async () => {
      const all = await readAll();
      if (!(variantId in all)) return;
      delete all[variantId];
      await writeAll(all);
    });

  /** Solo modifica seguimientos que siguen existiendo: nunca vuelve a crear uno borrado. */
  const update = (variantId: string, changes: WatchUpdate): Promise<void> =>
    serial(async () => {
      const all = await readAll();
      const current = all[variantId];
      if (!current) return;
      all[variantId] = { ...current, ...changes };
      await writeAll(all);
    });

  const get = (variantId: string): Promise<Watch | null> =>
    serial(async () => (await readAll())[variantId] ?? null);
  const list = (): Promise<Watch[]> =>
    serial(async () => Object.values(await readAll()).sort((a, b) => a.createdAt - b.createdAt));

  return { add, remove, update, get, list };
}

export type WatchStore = ReturnType<typeof createWatchStore>;
