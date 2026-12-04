import { defineConfig } from "@playwright/test";

/** End-to-end tests against a production build on port 3100 and a throwaway database. */
const DATABASE_URL = "postgresql://postgres:postgres@localhost:5442/small_accounting_e2e";

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  globalTeardown: "./e2e/global-teardown.ts",
  use: { baseURL: "http://localhost:3100", trace: "retain-on-failure" },
  projects: [
    { name: "setup", testMatch: /setup\.ts/ },
    { name: "flows", testMatch: /\.spec\.ts/, dependencies: ["setup"], use: { storageState: "e2e/.auth/owner.json" } },
  ],
  webServer: {
    command: "sh e2e/prepare-db.sh && pnpm build && pnpm exec next start -p 3100",
    url: "http://localhost:3100/api/auth/ok",
    reuseExistingServer: false,
    timeout: 300_000,
    env: { DATABASE_URL, BETTER_AUTH_URL: "http://localhost:3100", APP_TIME_ZONE: "America/Chicago", EMAIL_DISABLED: "1" },
  },
});
