/** Subconjunto de `chrome.storage.local` que usa la extensión (inyectable en pruebas). */
export interface KeyValueStorage {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}
