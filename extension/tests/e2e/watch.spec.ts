import { execFileSync } from "node:child_process";
import path from "node:path";
import { acceptNoticeInPanel, expect, fixture, panel, test } from "./support.ts";

const WORKER_DIR = path.resolve(import.meta.dirname, "../../../worker");
const ROSA = "MLM:catalog:MLM47104346:MLM47112282";

function seedObservations(variantId: string, priceMinor: number, count: number): void {
  execFileSync(
    "npx",
    [
      "tsx",
      "scripts/seed-observations.ts",
      variantId,
      String(priceMinor),
      String(count),
      "--persist-to",
      ".wrangler/e2e",
    ],
    {
      cwd: WORKER_DIR,
      stdio: "ignore",
    },
  );
}

/** Ejecuta el recálculo como lo haría el cron de cada minuto. */
async function runRecompute(): Promise<void> {
  const response = await fetch(
    `http://127.0.0.1:${process.env.E2E_API_PORT ?? "8787"}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent("* * * * *")}`,
  );
  expect(response.ok).toBe(true);
}

test("4.10 seguir con objetivo: exactamente una notificación por bajada", async ({
  context,
  page,
}) => {
  await page.goto(fixture("catalog-variant-b").url);
  await acceptNoticeInPanel(page);
  const box = panel(page);
  await box.getByLabel("Precio objetivo (opcional)").fill("8,000");
  await box.getByRole("button", { name: "Seguir" }).click();
  await expect(box.getByText("Siguiendo · objetivo $8,000")).toBeVisible();

  seedObservations(ROSA, 790000, 3);
  await runRecompute();

  const worker = context.serviceWorkers()[0];
  if (!worker) throw new Error("sin service worker");
  // Se registran las notificaciones creadas para poder contarlas.
  await worker.evaluate(() => {
    const created: string[] = [];
    (globalThis as { __netoNotifications?: string[] }).__netoNotifications = created;
    const api = chrome.notifications as unknown as {
      create: (id: string, options: { title: string; message: string }) => Promise<string>;
    };
    const original = api.create.bind(api);
    api.create = (id, options) => {
      created.push(`${options.title} | ${options.message}`);
      return original(id, options);
    };
  });
  const poll = () =>
    worker.evaluate(() =>
      (globalThis as unknown as { __netoPollWatches: () => Promise<void> }).__netoPollWatches(),
    );
  const notifications = () =>
    worker.evaluate(
      () => (globalThis as { __netoNotifications?: string[] }).__netoNotifications ?? [],
    );

  await poll();
  expect(await notifications()).toEqual([
    "Bajó de precio: Samsung Galaxy A56 5g 256 GB 8 GB RAM Rosa (Rosa, 256 GB, 8 GB) | Ahora cuesta $7,900 (tu objetivo: $8,000)",
  ]);
  await poll();
  expect(await notifications()).toHaveLength(1);
});
