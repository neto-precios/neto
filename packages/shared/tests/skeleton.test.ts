import { expect, it } from "vitest";
import { SHARED_PACKAGE } from "../src/index.ts";

it("exporta el paquete compartido", () => {
  expect(SHARED_PACKAGE).toBe("@neto/shared");
});
