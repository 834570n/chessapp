import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { execSync } from 'node:child_process';

// Shown in Settings so it's easy to check which version a device is running.
function appVersion() {
  let sha = (process.env.GITHUB_SHA || '').slice(0, 7);
  try { if (!sha) sha = execSync('git rev-parse --short HEAD').toString().trim(); } catch (e) { sha = 'dev'; }
  return `${sha} · built ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

// base './' so the build works from any sub-path (e.g. GitHub Pages /chess-study/).
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  build: { target: 'es2020', chunkSizeWarningLimit: 1200 },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: {
        name: 'Chess Study',
        short_name: 'Chess Study',
        description: 'Offline repertoire, drills, game review and Stockfish 19',
        theme_color: '#ff4e3a',
        background_color: '#ff4e3a',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/icon-192-v2.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512-v2.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512-v2.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precache the app shell, bundled PGNs and the lite engine (about 3 MB in all).
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,pgn,txt,json}', 'engine/stockfish-19-lite-single.wasm'],
        globIgnores: ['engine/stockfish-19-single.*'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: 'index.html',
        clientsClaim: true,
        skipWaiting: true,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // The full 94 MB engine is cached on first use (Settings > Engine > download).
            urlPattern: /engine\/stockfish-19-single\.(js|wasm)$/,
            handler: 'CacheFirst',
            options: { cacheName: 'engine-full', expiration: { maxEntries: 4 }, rangeRequests: false },
          },
        ],
      },
    }),
  ],
});
