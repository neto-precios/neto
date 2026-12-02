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

export type Job = (deps: Deps) => Promise<void>;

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
  await runJobs(jobs, deps);
}

/**
 * Corre los trabajos en orden; el fallo de uno no impide los siguientes (p. ej. la purga de datos
 * de red, obligatoria a las 48 h, no depende de que termine la confianza). Al final relanza.
 */
export async function runJobs(jobs: readonly Job[], deps: Deps): Promise<void> {
  const errors: unknown[] = [];
  for (const job of jobs) {
    try {
      await job(deps);
    } catch (error) {
      errors.push(error);
      console.error(
        JSON.stringify({
          event: "scheduled_job_failed",
          job: job.name,
          message: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, "Fallaron varios trabajos programados");
}
