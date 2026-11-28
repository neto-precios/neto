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
