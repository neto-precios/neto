import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FIXTURES_DIR } from "../support/fixtures.ts";

// Los fixtures se capturan con sesión iniciada (R9): esta prueba es la red de seguridad del
// saneado. Si falla, el fixture NO debe versionarse.
const FORBIDDEN: Array<[string, RegExp]> = [
  [
    "código postal junto a CP/C.P./zip",
    /(?:\bC\.?\s?P\.?|zip[_ -]?code|postal[_ -]?code|cpCookie)\D{0,20}\d{5}\b/i,
  ],
  [
    "campo de región o dirección de entrega",
    /addressRegion|shippingDestination|address_id|destination_data|"destination"/i,
  ],
  ["loyalty_level", /loyalty_level/i],
  ["shippingDetails", /shippingDetails/i],
  ["tokens o identificadores de sesión/dispositivo", /csrf|token|d2id|recaptcha|session/i],
  ["datos de la cuenta", /nickname|currentUser|buyerId|"user_id"|"email"/i],
  ["dirección de correo", /[\w.+-]+@[\w-]+\.[\w.]+/],
  ["texto de envío personalizado", /Enviar a\s|Mis compras/i],
];

const files = readdirSync(FIXTURES_DIR).filter(
  (file) => file.endsWith(".html") || file.endsWith(".json"),
);

describe("fixtures saneados", () => {
  it("hay fixtures versionados", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)("%s no contiene datos personales", (file) => {
    const content = readFileSync(path.join(FIXTURES_DIR, file), "utf8");
    const found = FORBIDDEN.filter(([, pattern]) => pattern.test(content)).map(([label]) => label);
    expect(found).toEqual([]);
  });
});
