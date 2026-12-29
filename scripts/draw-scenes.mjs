// Draws the scenes behind Hydra bay and Light trail: node scripts/draw-scenes.mjs (needs Python 3 and Playwright).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const page = await browser.newPage();
for (const [scene, name, scale] of [['hydra', 'tall', 2.75], ['hydra', 'wide', 1.25], ['grid', 'tall', 2.75], ['grid', 'wide', 1.25]]) {
  const folder = mkdtempSync(join(tmpdir(), `${scene}-`));
  execFileSync('python3', [`scripts/draw-${scene}.py`, folder]);
  const svg = readFileSync(join(folder, `${name}.svg`), 'utf8');
  const data = await page.evaluate(async ([source, k]) => {
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * k);
    canvas.height = Math.round(image.height * k);
    const c = canvas.getContext('2d');
    c.drawImage(image, 0, 0, canvas.width, canvas.height);
    // A breath of grain, so the sky has no bands.
    const px = c.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0, n = 1; i < px.data.length; i += 4) { n = (n * 16807) % 2147483647; const g = (n % 5) - 2; px.data[i] += g; px.data[i + 1] += g; px.data[i + 2] += g; }
    c.putImageData(px, 0, 0);
    return canvas.toDataURL('image/webp', 0.84).split(',')[1];
  }, [svg, scale]);
  writeFileSync(`src/art/files/${scene}-${name}.webp`, Buffer.from(data, 'base64'));
}
await browser.close();
