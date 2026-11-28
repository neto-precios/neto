import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { PageExtraction } from "@neto/shared";

export const FIXTURES_DIR = path.resolve(import.meta.dirname, "../fixtures/mercadolibre");

export interface FixtureMeta {
  url: string;
  capturedAt: string;
  source: "real" | "synthetic";
  derivedFrom?: string;
  note?: string;
  expected: PageExtraction;
}

export interface Fixture {
  name: string;
  html: string;
  meta: FixtureMeta;
}

export function loadFixtures(): Fixture[] {
  return readdirSync(FIXTURES_DIR)
    .filter((file) => file.endsWith(".html"))
    .sort()
    .map((file) => {
      const name = file.replace(/\.html$/, "");
      return {
        name,
        html: readFileSync(path.join(FIXTURES_DIR, file), "utf8"),
        meta: JSON.parse(
          readFileSync(path.join(FIXTURES_DIR, `${name}.meta.json`), "utf8"),
        ) as FixtureMeta,
      };
    });
}

export function loadFixture(caseName: string): Fixture {
  const fixture = loadFixtures().find((f) => f.name.endsWith(`-${caseName}`));
  if (!fixture) throw new Error(`Fixture inexistente: ${caseName}`);
  return fixture;
}

/** Parsea sin ejecutar scripts (DOMParser no los ejecuta). */
export function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}
