import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["src/**/*.test.ts"],
    // The health tests were written against a configured owner; these are sample values, not anyone's.
    env: { NEXT_PUBLIC_HEALTH_REST_DAYS: "wed,fri", NEXT_PUBLIC_NUTRITION_GOALS: "calories=2600,protein=200" },
  },
});
