import { defineConfig } from "vitest/config";

// Vitest 4 sustituye vitest.workspace.ts por `test.projects`. La cobertura usa istanbul porque
// es el único proveedor compatible con el pool de Workers (R4).
export default defineConfig({
  test: {
    projects: ["packages/shared", "extension", "worker"],
    coverage: {
      provider: "istanbul",
      include: ["packages/shared/src/**", "extension/src/**", "worker/src/**"],
      exclude: ["**/*.d.ts", "**/*.html"],
      reporter: ["text-summary", "html"],
      thresholds: {
        lines: 70,
        "packages/shared/src/domain/**": { lines: 90 },
        "extension/src/adapters/**": { lines: 90 },
      },
    },
  },
});
