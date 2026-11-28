import { NetOrigin } from "./adapters/net-origin.ts";
import type { Deps } from "./deps.ts";
import { recomputeDirtyVariants } from "./services/recompute.ts";
import { applyRetention } from "./services/retention.ts";
import { recomputeTrust } from "./services/trust-job.ts";

export const CRON = {
  everyMinute: "* * * * *",
  hourly: "0 * * * *",
  daily: "0 3 * * *",
} as const;

type Job = (deps: Deps) => Promise<void>;

const purgeNetData: Job = (deps) => new NetOrigin(deps.env.DB).purge(deps.clock.now());

// contracts/api.md § Trabajos programados.
const JOBS: Record<string, Job[]> = {
  [CRON.everyMinute]: [recomputeDirtyVariants],
  [CRON.hourly]: [recomputeTrust, purgeNetData],
  [CRON.daily]: [applyRetention],
};

/** Ejecuta los trabajos asociados a una expresión cron; una expresión desconocida es un error. */
export async function runScheduled(cron: string, deps: Deps): Promise<void> {
  const jobs = JOBS[cron];
  if (!jobs) throw new Error(`Expresión cron sin trabajos asociados: ${cron}`);
  for (const job of jobs) await job(deps);
}
