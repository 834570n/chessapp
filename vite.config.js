import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';

// Shown in Settings so it's easy to check which version a device is running.
function appVersion() {
  let sha = (process.env.GITHUB_SHA || '').slice(0, 7);
  try { if (!sha) sha = execSync('git rev-parse --short HEAD').toString().trim(); } catch (e) { sha = 'dev'; }
  return `${sha} · built ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

// What the published page may load and talk to, as a Content-Security-Policy. If foreign code ever
// got into the page, the browser would refuse to run it or to send saved tokens anywhere else.
// A new outside service must be added to connect-src. Not used by `npm run dev`.
const CONNECT = ['https://api.github.com', 'https://gist.githubusercontent.com', 'https://lichess.org',
  'https://explorer.lichess.ovh', 'https://api.chess.com', 'ws://localhost:*', 'ws://127.0.0.1:*'];
function contentSecurityPolicy() {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
          .map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
        const policy = [
          "default-src 'self'",
          `script-src 'self' 'wasm-unsafe-eval' ${hashes.join(' ')}`,
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob:",
          "font-src 'self' data:",
          `connect-src 'self' ${CONNECT.join(' ')}`,
          "object-src 'none'",
          "base-uri 'none'",
          "form-action 'none'",
        ].join('; ');
        return html.replace('<meta charset="UTF-8" />', `$&\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
      },
    },
  };
}

// base './' so the build works from any sub-path (e.g. GitHub Pages /chess-study/).
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  build: { target: 'es2020', chunkSizeWarningLimit: 1200 },
  plugins: [
    contentSecurityPolicy(),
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
