import { defineConfig } from "vitest/config";

// Les specs Playwright vivent dans e2e/ et ne doivent pas être exécutées par
// Vitest (elles importent @playwright/test et démarrent un navigateur).
export default defineConfig({
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    exclude: ["e2e/**", "node_modules/**", "dist/**", "dist-cors/**"],
  },
});
