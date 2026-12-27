import { defineConfig } from '@playwright/test';

// Set only on machines that lack some of the browser's system libraries.
const libraries = process.env.E2E_BROWSER_LIBS;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: true,
  workers: 4,
  timeout: 30_000,
  reporter: 'list',
  use: {
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
    actionTimeout: 10_000,
    launchOptions: libraries ? { env: { ...process.env, LD_LIBRARY_PATH: libraries } as Record<string, string> } : {},
  },
});
