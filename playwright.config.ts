import { defineConfig, devices } from '@playwright/test';

// E2E tests drive the real game in a real browser: real keyboard events,
// real game loop, real WebGL. The game's ?test mode only freezes the clock,
// so each test decides exactly how many frames pass.
//
// Uses Playwright's bundled Chromium (`npx playwright install chromium`).
// Set CHROME_PATH to use an already-installed Chrome instead.
const executablePath = process.env.CHROME_PATH;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:4174',
    ...devices['Desktop Chrome'],
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      // Software WebGL so the tests also run on machines without a GPU (CI).
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
  },
  webServer: {
    command: 'npx vite build && npx vite preview',
    url: 'http://localhost:4174',
    // Never reuse a running server: it may be serving an old build, and then
    // the tests check stale code while reporting green (this happened).
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
