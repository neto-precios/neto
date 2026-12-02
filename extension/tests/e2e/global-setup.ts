import { execFileSync } from "node:child_process";
import path from "node:path";

export const BUILD_ONLINE = "dist-e2e/online";
export const BUILD_OFFLINE = "dist-e2e/offline";

const ROOT = path.resolve(import.meta.dirname, "../..");

function build(outDir: string, apiOrigin: string): void {
  execFileSync("npx", ["tsx", "scripts/build.ts"], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, API_ORIGIN: apiOrigin, BUILD_OUT_DIR: outDir },
  });
}

export default function globalSetup(): void {
  build(BUILD_ONLINE, `http://localhost:${process.env.E2E_API_PORT ?? "8787"}`);
  // Puerto sin servidor: simula el servicio caído (quickstart 4.11).
  build(BUILD_OFFLINE, "http://localhost:8799");
}
