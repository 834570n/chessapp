import { defineConfig } from 'vitest/config';

// Separate from vite.config.js so the PWA plugin stays out of tests.
export default defineConfig({
  test: {
    include: ['test/**/*.test.js'], // the browser tests have their own runner
    environment: 'node',
    css: { include: [/cburnett/] }, setupFiles: ['test/setup.js'],
    testTimeout: 20000, // some tests install the whole bundle, which is slow on GitHub's machines
  },
});
