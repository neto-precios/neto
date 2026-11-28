import { env, SELF } from "cloudflare:test";
import { expect, it } from "vitest";

it("D1 local está disponible", async () => {
  const row = await env.DB.prepare("SELECT 1 AS one").first<{ one: number }>();
  expect(row?.one).toBe(1);
});

it("el Worker responde", async () => {
  const response = await SELF.fetch("http://localhost/");
  expect(response.status).toBe(200);
});
