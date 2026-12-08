import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  // Uses the installed Chrome so no browser download is needed.
  // Format panels start compact; the specs drive the full panels, so they start expanded (compact.spec.ts overrides this).
  use: {
    baseURL: "http://127.0.0.1:5174",
    channel: "chrome",
    storageState: {
      cookies: [],
      origins: [
        { origin: "http://127.0.0.1:5174", localStorage: [{ name: "vt.formatExpanded", value: "1" }] },
      ],
    },
  },
  webServer: { command: "npm run dev:browser", url: "http://127.0.0.1:5174", reuseExistingServer: true },
});
