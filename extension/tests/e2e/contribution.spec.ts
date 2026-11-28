import {
  acceptNoticeInOnboarding,
  acceptNoticeInPanel,
  expect,
  extractionFailureCount,
  fixture,
  observationCount,
  panel,
  test,
} from "./support.ts";

test.describe("contribución (US2)", () => {
  test("4.1 la instalación abre la bienvenida y no envía nada antes del aviso", async ({
    context,
    page,
  }) => {
    await expect
      .poll(() => context.pages().some((p) => p.url().endsWith("/onboarding.html")))
      .toBe(true);
    const before = await observationCount();
    await page.goto(fixture("catalog-variant-a").url);
    await expect(panel(page).getByRole("button", { name: "Entendido" })).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await observationCount()).toBe(before);
  });

  test("4.3 tras el aviso, una visita envía exactamente una observación", async ({ page }) => {
    const before = await observationCount();
    await page.goto(fixture("item-no-variants").url);
    await acceptNoticeInPanel(page);
    await expect(
      panel(page).getByText("Aún no hay historial; tu visita empieza a construirlo"),
    ).toBeVisible();
    await expect.poll(observationCount).toBe(before + 1);
    await page.waitForTimeout(1000);
    expect(await observationCount()).toBe(before + 1);
  });

  test("4.5 con la contribución desactivada no se envía nada y el historial sigue visible", async ({
    context,
    page,
    extensionId,
  }) => {
    await acceptNoticeInOnboarding(context, extensionId);
    const options = await context.newPage();
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    const toggle = options.getByLabel("Aportar precios de forma anónima");
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await options.close();

    const before = await observationCount();
    await page.goto(fixture("catalog-variant-b").url);
    await expect(panel(page).locator('[data-stat="current"]')).toHaveText("$8,749");
    await page.waitForTimeout(1500);
    expect(await observationCount()).toBe(before);
  });

  test("4.6 con fuentes en desacuerdo no hay observación, sí un reporte, y la página queda intacta", async ({
    context,
    page,
    extensionId,
  }) => {
    await acceptNoticeInOnboarding(context, extensionId);
    const observationsBefore = await observationCount();
    const failuresBefore = await extractionFailureCount();
    const disagree = fixture("price-sources-disagree");
    await page.goto(disagree.url);
    await expect.poll(extractionFailureCount).toBe(failuresBefore + 1);
    expect(await observationCount()).toBe(observationsBefore);
    await expect(page.locator("div[data-neto-panel]")).toHaveCount(0);
    await expect(page.locator("h1.ui-pdp-title")).toHaveText(
      "Anfora Barro Bruñido Hecho Mano Artesania Mexicana",
    );
  });
});
