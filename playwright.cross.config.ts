import { defineConfig, devices } from "@playwright/test";

// Simulation Netlify : le site statique (port 5174) appelle l'API Companion
// (port 8787) en cross-origin. L'API doit autoriser cette origine.
export default defineConfig({
  testDir: "./e2e",
  testMatch: /cross-origin\.spec\.ts/,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:5174",
    ...devices["Desktop Chrome"],
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "fr-FR",
  },
  webServer: {
    command: "node e2e/static-server.mjs dist-cors 5174",
    url: "http://127.0.0.1:5174/",
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
