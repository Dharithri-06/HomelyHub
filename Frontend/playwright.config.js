import { defineConfig, devices } from "@playwright/test";

// Real-browser end-to-end tests.
//
// These are NOT a substitute for the jsdom harness in `qa/`; they cover
// what jsdom cannot: real layout, real cookies, real navigation, real
// network and real mobile viewports.
//
// Run (local):
//   npx playwright install chromium
//   npm run test:e2e:ui
//
// The webServer block boots Vite automatically. The API must already be
// running: `cd backend && npm run dev:embedded`.
export default defineConfig({
  testDir: "./e2e",
  // One worker: the journeys share a database and assert on real rows.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "e2e-report" }]],
  timeout: 60_000,
  expect: { timeout: 10_000 },

  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:5173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // Escape hatch for environments that cannot download Playwright's
    // own browser build (locked-down CI, sandboxes): point
    // PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH at any compatible Chromium.
    // The default (unset) uses `npx playwright install chromium`, which
    // also ships ffmpeg for failure videos; a custom binary has no
    // ffmpeg, so video is switched off in that mode (traces and
    // screenshots still work).
    video: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? "off" : "retain-on-failure",
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? {
          launchOptions: {
            executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
          },
          chromiumSandbox: false,
        }
      : {}),
  },

  projects: [
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      // A real phone viewport AND touch input, so drawer/scroll behaviour
      // is exercised the way a guest actually uses it.
      name: "mobile-chromium",
      use: { ...devices["Pixel 7"] },
    },
  ],

  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort",
    url: "http://localhost:5173",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
