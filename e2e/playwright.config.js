// End-to-end tests: a real browser drives the real Next.js app, which talks to the
// real Express API backed by an in-memory MongoDB. Dedicated ports (8100/3100) so a
// local `npm run dev` on 8000/3000 is never touched.
const path = require("path");
const { defineConfig, devices } = require("@playwright/test");

const API_PORT = 8100;
const WEB_PORT = 3100;
const WEB_URL = `http://localhost:${WEB_PORT}`;
const API_URL = `http://localhost:${API_PORT}`;
const MAIL_FILE = path.join(__dirname, ".mail", "last-email.json");

module.exports = defineConfig({
  testDir: "./tests",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1, // one shared backend; specs use separate accounts but run one at a time
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  metadata: { apiUrl: API_URL, mailFile: MAIL_FILE },
  webServer: [
    {
      command: "node scripts/e2e-server.js",
      cwd: path.join(__dirname, "..", "server"),
      url: `${API_URL}/api/health`,
      reuseExistingServer: false,
      timeout: 180_000, // first run may download a MongoDB binary
      env: {
        PORT: String(API_PORT),
        FRONTEND_URL: WEB_URL,
        APP_URL: WEB_URL,
        DEV_MAIL_FILE: MAIL_FILE,
      },
    },
    {
      // NEXT_PUBLIC_* values are baked in at build time, so build against the e2e API.
      command: `npm run build && npx next start -p ${WEB_PORT}`,
      cwd: path.join(__dirname, "..", "client"),
      url: WEB_URL,
      reuseExistingServer: false,
      timeout: 300_000,
      env: { NEXT_PUBLIC_API_BASE_URL: API_URL },
    },
  ],
});
