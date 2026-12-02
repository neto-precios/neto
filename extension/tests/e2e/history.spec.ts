import { acceptNoticeInPanel, expect, fixture, panel, test } from "./support.ts";

test.describe("historial (US1)", () => {
  test("4.2 muestra el historial en menos de 2 s y el rango de 30 días recalcula", async ({
    page,
  }) => {
    const graphite = fixture("catalog-variant-a");
    await page.goto(graphite.url);
    const box = panel(page);
    await expect(box.getByRole("heading", { name: "Historial de precios" })).toBeVisible({
      timeout: 2000,
    });
    await acceptNoticeInPanel(page);
    await expect(box.locator('[data-stat="max"]')).toHaveText("$7,499", { timeout: 2000 });
    await expect(box.locator('[data-stat="current"]')).toHaveText("$7,099");
    await expect(box.locator('[data-stat="first"]')).toBeVisible();
    await expect(box.locator("svg")).toBeVisible();
    await box.getByRole("button", { name: "30 días" }).click();
    await expect(box.locator('[data-stat="max"]')).toHaveText("$7,299");
  });

  test("4.3 un producto sin datos muestra el estado vacío", async ({ page }) => {
    await page.goto(fixture("item-no-variants").url);
    await acceptNoticeInPanel(page);
    await expect(
      panel(page).getByText("Aún no hay historial; tu visita empieza a construirlo"),
    ).toBeVisible();
  });

  test("4.4 al cambiar de variante nunca se muestran datos de la anterior", async ({ page }) => {
    const graphite = fixture("catalog-variant-a");
    const stale = fixture("catalog-variant-spa-stale");
    await page.goto(graphite.url);
    await acceptNoticeInPanel(page);
    await expect(panel(page).locator('[data-stat="current"]')).toHaveText("$7,099");

    // Reproduce lo que hace ML al elegir otra variante: cambia URL y DOM sin recargar; el JSON-LD
    // y el estado embebido siguen siendo de la variante anterior.
    const staleBody = stale.html.slice(
      stale.html.indexOf("<main"),
      stale.html.indexOf("</main>") + 7,
    );
    await page.evaluate(
      ({ url, body }) => {
        history.pushState({}, "", url);
        const main = document.querySelector("main");
        if (main) main.outerHTML = body;
      },
      { url: stale.url, body: staleBody },
    );
    await expect(
      panel(page).getByText("No pudimos leer el precio de esta variante; recarga la página"),
    ).toBeVisible();
    await expect(panel(page).getByText("$7,099")).toHaveCount(0);

    // Al recargar, las tres fuentes coinciden y se muestra la otra variante.
    await page.goto(fixture("catalog-variant-b").url);
    await expect(panel(page).locator('[data-stat="current"]')).toHaveText("$8,749");
  });
});

test.describe("sin servicio", () => {
  test.use({ build: "dist-e2e/offline" });

  test("4.11 muestra «Historial no disponible ahora» y la página sigue intacta", async ({
    page,
  }) => {
    const graphite = fixture("catalog-variant-a");
    await page.goto(graphite.url);
    await acceptNoticeInPanel(page);
    await expect(panel(page).getByText("Historial no disponible ahora")).toBeVisible();
    await expect(page.locator("h1.ui-pdp-title")).toHaveText(
      "Samsung Galaxy A56 5g Dual Sim 256 Gb Awesome Graphite 8 Gb Ram",
    );
    await expect(page.locator(".ui-pdp-price__second-line [itemprop=price]")).toHaveAttribute(
      "content",
      "7099",
    );
  });
});
