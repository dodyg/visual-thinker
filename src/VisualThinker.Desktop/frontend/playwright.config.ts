import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  // Uses the installed Chrome so no browser download is needed.
  use: { baseURL: "http://127.0.0.1:5174", channel: "chrome" },
  webServer: { command: "npm run dev:browser", url: "http://127.0.0.1:5174", reuseExistingServer: true },
});
