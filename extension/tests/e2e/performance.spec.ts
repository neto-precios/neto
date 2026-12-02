import { acceptNoticeInPanel, expect, fixture, panel, test } from "./support.ts";

const LOADS = 20;

test("SC-001: en 20 cargas el panel aparece en < 200 ms y el historial en < 2 s tras la carga", async ({
  page,
}) => {
  test.setTimeout(120_000);
  // Marca en la página cuándo termina la carga y cuándo aparece el panel (cualquier estado).
  await page.addInitScript(() => {
    const marks: { load?: number; panel?: number } = {};
    (window as unknown as { __netoMarks: typeof marks }).__netoMarks = marks;
    addEventListener("load", () => {
      marks.load = performance.now();
    });
    new MutationObserver(() => {
      if (marks.panel === undefined && document.querySelector("div[data-neto-panel]"))
        marks.panel = performance.now();
    }).observe(document, { childList: true, subtree: true });
  });
  const url = fixture("catalog-variant-a").url;
  await page.goto(url);
  await acceptNoticeInPanel(page);

  const timings: Array<{ panel: number; history: number }> = [];
  for (let i = 0; i < LOADS; i++) {
    await page.goto(url, { waitUntil: "load" });
    await expect(panel(page).locator('[data-stat="current"]')).toBeVisible({ timeout: 2000 });
    const { load, panelAt, now } = await page.evaluate(() => {
      const marks = (window as unknown as { __netoMarks: { load?: number; panel?: number } })
        .__netoMarks;
      return {
        load: marks.load ?? 0,
        panelAt: marks.panel ?? Number.POSITIVE_INFINITY,
        now: performance.now(),
      };
    });
    timings.push({ panel: panelAt - load, history: now - load });
  }
  console.info(`Panel tras la carga (ms): ${timings.map((t) => Math.round(t.panel)).join(", ")}`);
  for (const t of timings) {
    expect(t.panel).toBeLessThan(200);
    expect(t.history).toBeLessThan(2000);
  }
});
