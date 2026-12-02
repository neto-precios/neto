import { acceptNoticeInPanel, expect, fixture, panel, test } from "./support.ts";

test.describe("veredicto de descuento (US3)", () => {
  test("4.7 un precio de referencia nunca observado muestra el aviso y el precio habitual", async ({
    page,
  }) => {
    await page.goto(fixture("catalog-variant-a").url);
    await acceptNoticeInPanel(page);
    await expect(panel(page).locator("[data-verdict]")).toHaveText(
      "El precio de referencia no aparece en el historial. Precio habitual: $7,299",
    );
  });

  test("4.8 un precio por debajo del mínimo de 90 días muestra el indicador", async ({ page }) => {
    await page.goto(fixture("catalog-discount").url);
    await acceptNoticeInPanel(page);
    await expect(panel(page).locator("[data-lowest-90d]")).toHaveText("Precio más bajo en 90 días");
  });

  test("4.9 con 5 días de historial no hay veredicto: datos insuficientes", async ({ page }) => {
    await page.goto(fixture("item-variant-a").url);
    await acceptNoticeInPanel(page);
    await expect(panel(page).locator("[data-verdict]")).toHaveText(
      "Aún no hay datos suficientes para valorar este descuento",
    );
  });
});
