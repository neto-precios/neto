import type { Deps } from "./deps.ts";

export const CRON = {
  everyMinute: "* * * * *",
  hourly: "0 * * * *",
  daily: "0 3 * * *",
} as const;

type Job = (deps: Deps) => Promise<void>;

// Los trabajos se rellenan en US2 (recálculo, confianza, purga de sales y retención).
const JOBS: Record<string, Job[]> = {
  [CRON.everyMinute]: [],
  [CRON.hourly]: [],
  [CRON.daily]: [],
};

/** Ejecuta los trabajos asociados a una expresión cron; una expresión desconocida es un error. */
export async function runScheduled(cron: string, deps: Deps): Promise<void> {
  const jobs = JOBS[cron];
  if (!jobs) throw new Error(`Expresión cron sin trabajos asociados: ${cron}`);
  for (const job of jobs) await job(deps);
}
