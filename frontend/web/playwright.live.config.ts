// Live tests against a deployed environment (preprod). Not part of CI.
// SECUREHUB_LIVE_URL=https://<host> SECUREHUB_E2E_EMAIL=... SECUREHUB_E2E_PASSWORD=... \
//   npx playwright test --config playwright.live.config.ts
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/prod-validation",
  timeout: 60_000,
  workers: 1,
  reporter: [
    ["list"],
    [
      "html",
      {
        open: "never",
        outputFolder: process.env.LIVE_REPORT_DIR ?? "live-report",
      },
    ],
  ],
  use: {
    baseURL: process.env.SECUREHUB_LIVE_URL,
    screenshot: "off",
    trace: "off",
    ...devices["Desktop Chrome"],
  },
});
