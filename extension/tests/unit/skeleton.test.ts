import { expect, it } from "vitest";

it("el entorno de pruebas tiene DOM", () => {
  expect(document.createElement("div").tagName).toBe("DIV");
});
