import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "extension",
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    environment: "happy-dom",
  },
});
