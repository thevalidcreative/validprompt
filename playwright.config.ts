import { defineConfig, devices } from "@playwright/test";

const port = 3107;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { baseURL: `http://localhost:${port}` },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    // The production build with the fake AI. Run "npm run build" first.
    command: `npx next start -p ${port}`,
    url: `http://localhost:${port}/api/status`,
    reuseExistingServer: false,
    env: { AI_PROVIDER: "fake", USAGE_STORE: "memory", VISITOR_DAILY_LIMIT: "1000", SITE_DAILY_LIMIT: "1000", DATABASE_URL: "", DIRECT_URL: "" },
  },
});
