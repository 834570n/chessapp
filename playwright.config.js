import { defineConfig, devices } from '@playwright/test';

// The main paths through the built app (dist/) on a phone-sized screen: npm run build first.
export default defineConfig({
  testDir: 'browser-tests',
  timeout: 45000,
  forbidOnly: !!process.env.CI,
  use: { ...devices['Pixel 7'], baseURL: 'http://localhost:4173/', serviceWorkers: 'block' },
  webServer: { command: 'npm run preview -- --port 4173 --strictPort', url: 'http://localhost:4173/', reuseExistingServer: !process.env.CI },
});
