import type { Clock, IdGenerator } from "@neto/shared";
import { D1Repository } from "./adapters/d1-repository.ts";
import type { Env } from "./env.ts";
import { ulidGenerator } from "./ulid.ts";

/** Dependencias inyectables: las pruebas sustituyen reloj e IDs (principio II). */
export interface Deps {
  clock: Clock;
  ids: IdGenerator;
  repo: D1Repository;
  env: Env;
}

export type DepsFactory = (env: Env) => Deps;

export const systemClock: Clock = { now: () => Date.now() };

export const defaultDeps: DepsFactory = (env) => ({
  clock: systemClock,
  ids: ulidGenerator(systemClock),
  repo: new D1Repository(env.DB),
  env,
});
