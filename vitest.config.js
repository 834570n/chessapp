import { defineConfig } from 'vitest/config';

// Separate from vite.config.js so the PWA plugin stays out of tests.
export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['test/setup.js'],
  },
});
