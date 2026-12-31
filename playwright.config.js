import { defineConfig, devices } from '@playwright/test';

// The main paths through the built app (dist/) on a phone-sized screen, and the layout of every
// screen on several phones: npm run build first.
const layout = (phone, browserName = 'chromium') => ({ name: `layout ${phone}${browserName === 'webkit' ? ' (Safari)' : ''}`, testMatch: 'layout.spec.js', metadata: { phone }, use: { browserName } });

export default defineConfig({
  testDir: 'browser-tests',
  timeout: 90000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // On GitHub: use the whole machine, and stop once it is clear that something is broken. One broken
  // button once kept a run going for 35 minutes. Run the tests here to see every failure.
  // A test that fails there gets one more try, because every failed run sends an email. One that passes only
  // the second time is listed as flaky and marked on the run: fix it too, it may be a real fault.
  ...(process.env.CI ? { workers: '100%', maxFailures: 8, retries: 1, reporter: [['dot'], ['github']] } : {}),
  use: { actionTimeout: 30000, baseURL: 'http://localhost:4173/', serviceWorkers: 'block' },
  projects: [
    { name: 'app', testMatch: 'app.spec.js', use: { ...devices['Pixel 7'] } },
    { name: 'moves', testMatch: 'moves.spec.js', metadata: { phone: 'iphone' }, use: { ...devices['Pixel 7'] } },
    layout('iphone'), layout('small'), layout('sideways'),
    { name: 'themes', testMatch: 'themes.spec.js', metadata: { phone: 'iphone' } },
    { name: 'themes desktop', testMatch: 'themes.spec.js', metadata: { phone: 'desktop' } },
    { name: 'boards', testMatch: 'boards.spec.js', metadata: { phone: 'iphone' } },
    // Safari's engine, as on an iPhone. Only where it is installed, as in the checks on GitHub.
    ...(process.env.WEBKIT ? [layout('iphone', 'webkit'), { name: 'boards (Safari)', testMatch: 'boards.spec.js', metadata: { phone: 'iphone' }, use: { browserName: 'webkit' } }] : []),
  ],
  webServer: { command: 'npm run preview -- --port 4173 --strictPort', url: 'http://localhost:4173/', reuseExistingServer: !process.env.CI },
});
