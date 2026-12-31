// Boards as they are drawn, pixel by pixel (boards.js): in every theme, at every size a layout can give them.
import { test, expect } from './fixtures.js';
import { boardFlaws } from './boards.js';
import { THEME_IDS } from '../src/themes/ids.js';

// A board with the last move, a chosen piece and the squares it can go to.
async function puzzle(app) {
  await app.open();
  await app.page.locator('.day-step', { hasText: 'Puzzles' }).click();
  await expect(app.button('Hint')).toBeEnabled();
  await expect(app.page.locator('cg-board square.last-move')).toHaveCount(2);
  const from = await app.page.evaluate(() => { const mine = document.querySelector('.cg-wrap').classList.contains('orientation-black') ? 'black' : 'white'; return [...document.querySelectorAll(`cg-board piece.${mine}`)].map((p) => p.cgKey); });
  for (const sq of from) { await app.tapSquare(sq); if (await app.page.locator('cg-board square.move-dest').count()) return; }
}

test('in every theme', async ({ app }) => {
  await puzzle(app);
  for (const id of THEME_IDS) {
    await app.page.evaluate((t) => { document.documentElement.dataset.theme = t; }, id);
    if (process.env.BOARD_SHOTS) await app.page.locator('.cg-wrap').screenshot({ path: `${process.env.BOARD_SHOTS}/${id}.png` });
    expect.soft(await boardFlaws(app.page), id).toEqual({ seen: 1, flaws: [] });
  }
});

test('at every size', async ({ app }) => {
  await puzzle(app);
  for (let w = 200; w <= 377; w += 7.3) {
    // At another place each time: rounding depends on that too.
    await app.page.evaluate((px) => { const box = document.querySelector('.cg-wrap-outer'); box.style.cssText = `flex: none; width: ${px}px; max-width: none; margin: ${(px % 1).toFixed(2)}px 0 0 ${(px % 0.7).toFixed(2)}px`; }, w);
    expect.soft(await boardFlaws(app.page), `${w.toFixed(1)}px`).toEqual({ seen: 1, flaws: [] });
  }
});

test('the small boards of the pages', async ({ app }) => {
  await app.open();
  const look = async (name) => {
    let seen = 0;
    const room = await app.page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < Math.min(room, 2400); y += 400) {
      await app.page.evaluate((to) => window.scrollTo(0, to), y);
      const found = await boardFlaws(app.page);
      seen += found.seen;
      expect.soft(found.flaws, `${name}, scrolled ${y}px`).toEqual([]);
    }
    expect(seen, name).toBeGreaterThan(0);
  };
  await look('Today');
  await app.tab('study');
  await app.button('Guides').click();
  await expect(app.page.locator('.guide-card cg-board').first()).toBeVisible();
  await look('Guides');
  await app.tab('study');
  await app.button('All openings').click();
  await expect(app.page.locator('.bk-card-board cg-board').first()).toBeVisible();
  await look('All openings');
});
