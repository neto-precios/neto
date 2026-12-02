import { defineConfig } from "@playwright/test";

// e2e en Chromium con la extensión cargada (R21): los fixtures de ML se sirven con page.route y el
// servicio corre en `wrangler dev` con una D1 local propia, migrada y sembrada.
const WORKER_DIR = "../worker";
const PERSIST = ".wrangler/e2e";
// E2E_API_PORT permite correr los e2e con otro `wrangler dev` ocupando el 8787.
const PORT = process.env.E2E_API_PORT ?? "8787";
const SEED = `for f in seed/*.sql; do npx wrangler d1 execute neto --local --persist-to ${PERSIST} --file "$f" >/dev/null; done`;

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  timeout: 30_000,
  workers: 1,
  reporter: [["list"]],
  use: { trace: "retain-on-failure" },
  webServer: {
    command: [
      `cd ${WORKER_DIR}`,
      `rm -rf ${PERSIST}`,
      `npx wrangler d1 migrations apply neto --local --persist-to ${PERSIST} >/dev/null`,
      SEED,
      `npx wrangler dev --persist-to ${PERSIST} --port ${PORT} --ip 127.0.0.1`,
    ].join(" && "),
    url: `http://127.0.0.1:${PORT}/v1/history?siteId=MLM&kind=catalog&mlId=MLM000001&variantKey=default`,
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
