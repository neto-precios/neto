// Origen de red de una observación sin guardar la IP (R12, FR-012d). Cada día UTC tiene una sal
// aleatoria; la IP normalizada se resume con HMAC-SHA256(sal, ip) y cada resumen recibe un
// `net_group` aleatorio. Sales y grupos se borran a las 48 h: después, ni con acceso completo a la
// base se puede recuperar la IP ni vincular grupos de días distintos.

export const NET_DATA_TTL_MS = 48 * 3_600_000;

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const toHex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

/** IPv6 → prefijo /64 (un hogar o una oficina suelen tener un /64 completo); IPv4 sin cambios. */
export function normalizeIp(ip: string): string {
  if (!ip.includes(":")) return ip.trim();
  const [head = "", tail = ""] = ip.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = ip.includes("::")
    ? [...left, ...Array(8 - left.length - right.length).fill("0"), ...right]
    : left;
  const prefix = groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, ""));
  return `${prefix.join(":")}::/64`;
}

export class NetOrigin {
  constructor(private readonly db: D1Database) {}

  /** Grupo de red del día para la IP. La IP solo vive en memoria durante esta llamada. */
  async groupFor(ip: string, now: number): Promise<string> {
    const day = dayOf(now);
    const salt = await this.saltFor(day, now);
    const key = await crypto.subtle.importKey(
      "raw",
      salt,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const netHash = toHex(
      await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(normalizeIp(ip))),
    );
    await this.db
      .prepare(
        "INSERT OR IGNORE INTO net_groups (net_hash, day, net_group, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind(netHash, day, toHex(crypto.getRandomValues(new Uint8Array(16))), now)
      .run();
    const row = await this.db
      .prepare("SELECT net_group FROM net_groups WHERE net_hash = ?")
      .bind(netHash)
      .first<{ net_group: string }>();
    if (!row) throw new Error(`net_group no encontrado tras insertarlo (día ${day})`);
    return row.net_group;
  }

  private async saltFor(day: string, now: number): Promise<ArrayBuffer> {
    await this.db
      .prepare("INSERT OR IGNORE INTO net_salts (day, salt, created_at) VALUES (?, ?, ?)")
      .bind(day, crypto.getRandomValues(new Uint8Array(32)), now)
      .run();
    const row = await this.db
      .prepare("SELECT salt FROM net_salts WHERE day = ?")
      .bind(day)
      .first<{ salt: ArrayBuffer | number[] }>();
    if (!row) throw new Error(`Sal del día ${day} no encontrada tras insertarla`);
    return row.salt instanceof ArrayBuffer ? row.salt : new Uint8Array(row.salt).buffer;
  }

  /** Borra sales y grupos con más de 48 h. */
  async purge(now: number): Promise<void> {
    const cutoff = now - NET_DATA_TTL_MS;
    await this.db.batch([
      this.db.prepare("DELETE FROM net_salts WHERE created_at < ?").bind(cutoff),
      this.db.prepare("DELETE FROM net_groups WHERE created_at < ?").bind(cutoff),
    ]);
  }
}
