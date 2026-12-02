// Construye la extensión para Chrome y Firefox: un bundle IIFE por punto de entrada y un
// manifest.json por navegador (base + específico). Uso: API_ORIGIN=https://… npm run build
// BUILD_OUT_DIR cambia la carpeta de salida (por defecto dist/); los e2e la usan para una build sin servicio.
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";

const ROOT = path.resolve(import.meta.dirname, "..");
const BROWSERS = ["chrome", "firefox"] as const;
const ENTRIES = {
  background: "src/background/index.ts",
  content: "src/content/index.ts",
  onboarding: "src/ui/onboarding.ts",
  options: "src/ui/options.ts",
};
const PAGES = ["src/ui/onboarding.html", "src/ui/options.html"];
const ICONS = ["icons/icon-16.png", "icons/icon-48.png", "icons/icon-128.png"];

function readApiOrigin(): string {
  const value = process.env.API_ORIGIN;
  if (!value)
    throw new Error("API_ORIGIN es obligatorio (p. ej. API_ORIGIN=http://localhost:8787)");
  const origin = new URL(value).origin;
  if (origin !== value.replace(/\/+$/, ""))
    throw new Error(`API_ORIGIN debe ser solo un origen: ${value}`);
  return origin;
}

type Json = Record<string, unknown>;

async function readJson(file: string): Promise<Json> {
  return JSON.parse(await readFile(path.join(ROOT, file), "utf8")) as Json;
}

async function writeManifest(
  browser: (typeof BROWSERS)[number],
  apiOrigin: string,
  outDir: string,
) {
  const base = await readJson("manifests/base.json");
  const specific = await readJson(`manifests/${browser}.json`);
  const text = JSON.stringify({ ...base, ...specific }, null, 2).replaceAll(
    "<API_ORIGIN>",
    apiOrigin,
  );
  await writeFile(path.join(outDir, "manifest.json"), `${text}\n`);
}

async function buildBrowser(
  browser: (typeof BROWSERS)[number],
  apiOrigin: string,
  version: string,
) {
  const outDir = path.join(path.resolve(ROOT, process.env.BUILD_OUT_DIR ?? "dist"), browser);
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  await build({
    entryPoints: Object.fromEntries(
      Object.entries(ENTRIES).map(([name, file]) => [name, path.join(ROOT, file)]),
    ),
    outdir: outDir,
    bundle: true,
    format: "iife",
    target: ["chrome120", "firefox128"],
    minify: false,
    sourcemap: false,
    legalComments: "none",
    define: {
      __API_ORIGIN__: JSON.stringify(apiOrigin),
      __EXTENSION_VERSION__: JSON.stringify(version),
    },
    logLevel: "warning",
  });
  for (const page of PAGES)
    await copyFile(path.join(ROOT, page), path.join(outDir, path.basename(page)));
  await mkdir(path.join(outDir, "icons"), { recursive: true });
  for (const icon of ICONS) await copyFile(path.join(ROOT, icon), path.join(outDir, icon));
  await writeManifest(browser, apiOrigin, outDir);
}

const apiOrigin = readApiOrigin();
const { version } = (await readJson("manifests/base.json")) as { version: string };
for (const browser of BROWSERS) await buildBrowser(browser, apiOrigin, version);
console.info(`Extensión construida en dist/{chrome,firefox} con API_ORIGIN=${apiOrigin}`);
