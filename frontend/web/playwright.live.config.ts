// Live tests against a deployed environment (preprod). Not part of CI.
// SECUREHUB_LIVE_URL=https://<host> SECUREHUB_E2E_EMAIL=... SECUREHUB_E2E_PASSWORD=... \
//   npx playwright test --config playwright.live.config.ts
import { createRequire } from "node:module";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

// The specs live in tests/prod-validation/ at the repository root, outside this
// package, so Node is pointed at this package's node_modules to resolve
// @playwright/test. Workers inherit NODE_PATH from this process.
process.env.NODE_PATH = path.resolve("node_modules");
createRequire(import.meta.url)("node:module").Module._initPaths();

export default defineConfig({
  testDir: "../../tests/prod-validation",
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
