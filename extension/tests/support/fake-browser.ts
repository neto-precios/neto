import type { Logger } from "../../src/log.ts";
import type { KeyValueStorage } from "../../src/background/storage.ts";

/** `storage.local` en memoria con la misma API de promesas que `chrome.storage.local`. */
export class FakeStorage implements KeyValueStorage {
  readonly data = new Map<string, unknown>();
  private readonly listeners: Array<
    (changes: Record<string, { newValue?: unknown; oldValue?: unknown }>) => void
  > = [];

  async get(key: string): Promise<Record<string, unknown>> {
    return this.data.has(key) ? { [key]: structuredClone(this.data.get(key)) } : {};
  }

  async set(items: Record<string, unknown>): Promise<void> {
    const changes: Record<string, { newValue?: unknown; oldValue?: unknown }> = {};
    for (const [key, value] of Object.entries(items)) {
      changes[key] = { oldValue: this.data.get(key), newValue: structuredClone(value) };
      this.data.set(key, structuredClone(value));
    }
    for (const listener of this.listeners) listener(changes);
  }

  onChanged(
    listener: (changes: Record<string, { newValue?: unknown; oldValue?: unknown }>) => void,
  ): void {
    this.listeners.push(listener);
  }
}

export interface LoggedEntry {
  level: "info" | "warn" | "error";
  event: string;
  data: Record<string, unknown> | undefined;
}

export class MemoryLogger implements Logger {
  readonly entries: LoggedEntry[] = [];

  info(event: string, data?: Record<string, unknown>): void {
    this.entries.push({ level: "info", event, data });
  }

  warn(event: string, data?: Record<string, unknown>): void {
    this.entries.push({ level: "warn", event, data });
  }

  error(event: string, data?: Record<string, unknown>): void {
    this.entries.push({ level: "error", event, data });
  }

  events(): string[] {
    return this.entries.map((entry) => entry.event);
  }
}

export class FakeAlarms {
  readonly created = new Map<string, { periodInMinutes?: number }>();
  private readonly listeners: Array<(alarm: { name: string }) => void> = [];

  createCalls = 0;

  async get(name: string): Promise<{ name: string; periodInMinutes?: number } | undefined> {
    const info = this.created.get(name);
    return info ? { name, ...info } : undefined;
  }

  async create(name: string, info: { periodInMinutes?: number }): Promise<void> {
    this.createCalls++;
    this.created.set(name, info);
  }

  onAlarm(listener: (alarm: { name: string }) => void): void {
    this.listeners.push(listener);
  }

  fire(name: string): void {
    for (const listener of this.listeners) listener({ name });
  }
}

export class FakeNotifications {
  readonly shown: Array<{ id: string; title: string; message: string }> = [];
  private readonly clickListeners: Array<(id: string) => void> = [];

  async create(id: string, options: { title: string; message: string }): Promise<string> {
    this.shown.push({ id, title: options.title, message: options.message });
    return id;
  }

  onClicked(listener: (id: string) => void): void {
    this.clickListeners.push(listener);
  }

  click(id: string): void {
    for (const listener of this.clickListeners) listener(id);
  }
}

export class FakeClock {
  constructor(private current: number) {}

  now(): number {
    return this.current;
  }

  advance(ms: number): void {
    this.current += ms;
  }
}

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
