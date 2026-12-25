// Redraws every app icon PNG from public/icons/icon.svg: node scripts/build-icons.mjs
// The artwork is full-bleed, and the drawing stays inside the middle 80% circle, so the same
// picture works where phones round the corners and where Android crops it to a circle.
// When the picture changes, bump VERSION here, in vite.config.js and in index.html: browsers
// notice a new icon for an installed app by its new address.
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const VERSION = 'v2';
const dir = new URL('../public/icons/', import.meta.url);
const svg = readFileSync(new URL('icon.svg', dir), 'utf8');

const browser = await chromium.launch();
const page = await browser.newPage();
for (const size of [180, 192, 512]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await page.screenshot({ path: new URL(`icon-${size}-${VERSION}.png`, dir).pathname });
}
await browser.close();
