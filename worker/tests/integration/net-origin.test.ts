import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { NetOrigin, normalizeIp } from "../../src/adapters/net-origin.ts";
import { DAY, HOUR, rows, T0 } from "../support.ts";

const origin = () => new NetOrigin(env.DB);

describe("normalizeIp", () => {
  it("IPv6 se reduce al prefijo /64", () => {
    expect(normalizeIp("2001:db8:85a3:0:0:8a2e:370:7334")).toBe("2001:db8:85a3:0::/64");
    expect(normalizeIp("2001:DB8:85A3::1")).toBe("2001:db8:85a3:0::/64");
    expect(normalizeIp("::1")).toBe("0:0:0:0::/64");
  });

  it("IPv4 se conserva", () => {
    expect(normalizeIp("203.0.113.7")).toBe("203.0.113.7");
  });
});

describe("NetOrigin", () => {
  it("la misma IP el mismo día da el mismo grupo; otra IP, otro", async () => {
    const a = await origin().groupFor("203.0.113.7", T0);
    const b = await origin().groupFor("203.0.113.7", T0 + 5 * HOUR);
    const c = await origin().groupFor("203.0.113.8", T0);
    expect(a).toBe(b);
    expect(c).not.toBe(a);
  });

  it("dos IPv6 del mismo /64 comparten grupo", async () => {
    const a = await origin().groupFor("2001:db8:1:2:aaaa::1", T0);
    const b = await origin().groupFor("2001:db8:1:2:bbbb::2", T0);
    expect(a).toBe(b);
  });

  it("otro día da un grupo distinto (no se pueden vincular días)", async () => {
    const today = await origin().groupFor("203.0.113.7", T0);
    const tomorrow = await origin().groupFor("203.0.113.7", T0 + DAY);
    expect(tomorrow).not.toBe(today);
  });

  it("la IP no aparece en ninguna tabla", async () => {
    await origin().groupFor("203.0.113.77", T0);
    await origin().groupFor("2001:db8:abcd:12::5", T0);
    const tables = await rows<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'd1_%' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name <> 'sqlite_sequence'",
    );
    for (const { name } of tables) {
      const dump = JSON.stringify(await rows(`SELECT * FROM ${name}`));
      expect(dump).not.toContain("203.0.113.77");
      expect(dump).not.toContain("2001:db8:abcd");
    }
  });

  it("purge borra sales y grupos de más de 48 h", async () => {
    await origin().groupFor("203.0.113.7", T0);
    await origin().groupFor("203.0.113.7", T0 + 2 * DAY);
    await origin().purge(T0 + 2 * DAY + 1);
    expect(await rows("SELECT day FROM net_salts")).toEqual([{ day: "2026-11-03" }]);
    expect(await rows("SELECT day FROM net_groups")).toEqual([{ day: "2026-11-03" }]);
  });
});
