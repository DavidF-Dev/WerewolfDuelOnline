import { defineConfig, devices } from '@playwright/test';

const PORT = 5199;

export default defineConfig({
  testDir: 'e2e',
  testMatch: [
    'local-game.spec.ts',
    'showdown.spec.ts',
    'gallery.spec.ts',
    'kit.spec.ts',
    'cards.spec.ts',
    'bar.spec.ts',
    'layout.spec.ts',
    'dialogs.spec.ts',
    'wide.spec.ts',
    'home.spec.ts',
    'hover.spec.ts',
    'fonts.spec.ts',
    'rules.spec.ts',
    'tutorial.spec.ts',
    'announcements.spec.ts',
    'semantics.spec.ts',
    'keyboard.spec.ts',
    'text-spacing.spec.ts',
  ],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `pnpm dev --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
