import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { type BrowserContext, test as base, chromium, expect, type Page } from "@playwright/test";

const ROOT = path.resolve(import.meta.dirname, "../..");
const FIXTURES = path.join(ROOT, "tests/fixtures/mercadolibre");

interface FixturePage {
  name: string;
  url: string;
  html: string;
}

export function fixturePages(): FixturePage[] {
  return readdirSync(FIXTURES)
    .filter((file) => file.endsWith(".meta.json"))
    .map((file) => {
      const name = file.replace(/\.meta\.json$/, "");
      const meta = JSON.parse(readFileSync(path.join(FIXTURES, file), "utf8")) as { url: string };
      return {
        name,
        url: meta.url,
        html: readFileSync(path.join(FIXTURES, `${name}.html`), "utf8"),
      };
    });
}

export function fixture(caseName: string): FixturePage {
  const page = fixturePages().find((f) => f.name.endsWith(`-${caseName}`));
  if (!page) throw new Error(`Fixture inexistente: ${caseName}`);
  return page;
}

/** Sirve los fixtures en lugar de Mercado Libre: nunca se toca la red real (principio II). */
async function routeMercadoLibre(context: BrowserContext): Promise<void> {
  const pages = fixturePages();
  const handler = async (route: import("@playwright/test").Route) => {
    const requested = new URL(route.request().url());
    const match = pages.find((p) => {
      const url = new URL(p.url);
      return (
        url.host === requested.host &&
        url.pathname === requested.pathname &&
        url.search === requested.search
      );
    });
    if (match && route.request().resourceType() === "document") {
      await route.fulfill({
        status: 200,
        contentType: "text/html; charset=utf-8",
        body: match.html,
      });
    } else {
      await route.fulfill({ status: 404, body: "" });
    }
  };
  await context.route("https://www.mercadolibre.com.mx/**", handler);
  await context.route("https://articulo.mercadolibre.com.mx/**", handler);
}

async function launchWithExtension(buildDir: string): Promise<BrowserContext> {
  const extensionPath = path.join(ROOT, buildDir, "chrome");
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  await routeMercadoLibre(context);
  // Espera al service worker del background.
  if (context.serviceWorkers().length === 0) await context.waitForEvent("serviceworker");
  return context;
}

export const test = base.extend<{ build: string; context: BrowserContext; extensionId: string }>({
  build: ["dist-e2e/online", { option: true }],
  context: async ({ build }, use) => {
    const context = await launchWithExtension(build);
    await use(context);
    await context.close();
  },
  extensionId: async ({ context }, use) => {
    const worker = context.serviceWorkers()[0];
    await use(new URL(worker?.url() ?? "chrome-extension://unknown/").host);
  },
});

/** Texto visible del panel (Shadow DOM cerrado: se lee con el árbol de accesibilidad de Playwright). */
export function panel(page: Page) {
  return page.locator("div[data-neto-panel]");
}

export { expect };

// --- Estado del servicio (D1 local del e2e) ---

const D1_DIR = path.resolve(ROOT, "../worker/.wrangler/e2e/v3/d1/miniflare-D1DatabaseObject");

/** Consulta de solo lectura sobre la D1 local de `wrangler dev` (node:sqlite). */
export async function queryD1<T>(sql: string): Promise<T[]> {
  const { DatabaseSync } = await import("node:sqlite");
  const file = readdirSync(D1_DIR).find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite");
  if (!file) throw new Error(`No se encontró la D1 local en ${D1_DIR}`);
  const db = new DatabaseSync(path.join(D1_DIR, file), { readOnly: true });
  try {
    return db.prepare(sql).all() as T[];
  } finally {
    db.close();
  }
}

export async function observationCount(): Promise<number> {
  const [row] = await queryD1<{ n: number }>("SELECT COUNT(*) AS n FROM observations");
  return row?.n ?? 0;
}

export async function extractionFailureCount(): Promise<number> {
  const [row] = await queryD1<{ n: number | null }>(
    "SELECT SUM(count) AS n FROM extraction_failures",
  );
  return row?.n ?? 0;
}

/** Acepta el aviso de primer uso desde el panel en página (FR-010). */
export async function acceptNoticeInPanel(page: Page): Promise<void> {
  await panel(page).getByRole("button", { name: "Entendido" }).click();
}

/** Acepta el aviso desde la página de bienvenida (para páginas donde el panel no se monta). */
export async function acceptNoticeInOnboarding(
  context: BrowserContext,
  extensionId: string,
): Promise<void> {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/onboarding.html`);
  await page.getByRole("button", { name: "Entendido" }).click();
  await expect(page.getByText("Listo.")).toBeVisible();
  await page.close();
}
