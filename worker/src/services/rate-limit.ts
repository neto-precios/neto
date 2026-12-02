// Límites de abuso (R12, valores iniciales). Se cuentan sobre las observaciones guardadas; las
// redes compartidas (oficinas, CGNAT) tienen un margen mayor que una instalación.
export const LIMITS = {
  installationPerHour: 60,
  installationPerDay: 300,
  netGroupPerHour: 300,
  netGroupPerDay: 1500,
} as const;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export type RateLimitResult = { limited: false } | { limited: true; retryAfterSeconds: number };

interface Counts {
  installationHour: number;
  installationDay: number;
  netHour: number;
  netDay: number;
}

export async function checkRateLimit(
  db: D1Database,
  installationId: string,
  netGroup: string,
  now: number,
): Promise<RateLimitResult> {
  const counts = await db
    .prepare(
      `SELECT
         SUM(CASE WHEN installation_id = ?1 AND observed_at > ?3 THEN 1 ELSE 0 END) AS installationHour,
         SUM(CASE WHEN installation_id = ?1 THEN 1 ELSE 0 END) AS installationDay,
         SUM(CASE WHEN net_group = ?2 AND observed_at > ?3 THEN 1 ELSE 0 END) AS netHour,
         SUM(CASE WHEN net_group = ?2 THEN 1 ELSE 0 END) AS netDay
       FROM observations
       WHERE observed_at > ?4 AND (installation_id = ?1 OR net_group = ?2)`,
    )
    .bind(installationId, netGroup, now - HOUR_MS, now - DAY_MS)
    .first<Counts>();
  const c = {
    installationHour: 0,
    installationDay: 0,
    netHour: 0,
    netDay: 0,
    ...withoutNulls(counts),
  };
  if (c.installationHour >= LIMITS.installationPerHour || c.netHour >= LIMITS.netGroupPerHour) {
    return { limited: true, retryAfterSeconds: HOUR_MS / 1000 };
  }
  if (c.installationDay >= LIMITS.installationPerDay || c.netDay >= LIMITS.netGroupPerDay) {
    return { limited: true, retryAfterSeconds: DAY_MS / 1000 };
  }
  return { limited: false };
}

function withoutNulls(counts: Counts | null): Partial<Counts> {
  if (!counts) return {};
  return Object.fromEntries(
    Object.entries(counts).filter(([, v]) => v !== null),
  ) as Partial<Counts>;
}
