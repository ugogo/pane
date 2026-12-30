import { defineConfig } from '@playwright/test';

const port = 4173;

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list']],
  // Fonts render differently on each system, so only Linux compares images.
  ignoreSnapshots: process.platform !== 'linux',
  snapshotPathTemplate: '{testDir}/screenshots/{arg}{ext}',
  // Edges of scaled images are rounded differently on some processors.
  expect: { toHaveScreenshot: { maxDiffPixels: 10 } },
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
    timezoneId: 'UTC',
    // Draw text the same way on every Linux machine.
    launchOptions: {
      args: ['--font-render-hinting=none', '--disable-lcd-text'],
    },
  },
  webServer: {
    command: `pnpm run preview --port ${port} --strictPort`,
    port,
    reuseExistingServer: false,
  },
});
