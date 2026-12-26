// Every theme on the main screens, on a phone and on a desktop: text that can be read, nothing cut
// off or covered, and the choice remembered.
import { test, expect, reviewedGame } from './fixtures.js';
import { contrast } from './contrast.js';
import { THEME_IDS } from '../src/themes/ids.js';

for (const id of THEME_IDS) {
  test(`theme ${id}`, async ({ app, phone }) => {
    test.setTimeout(150000);
    const { page, button } = app;
    const look = async (name, opts) => {
      const unreadable = await page.evaluate(contrast);
      if (process.env.LAYOUT_SHOTS) for (const f of unreadable) console.log(`${id} | ${name} | ${f}`);
      expect.soft(unreadable, `${id}, ${name}`).toEqual([]);
      if (phone.mobile !== false) await app.check(name, opts);
      else if (process.env.LAYOUT_SHOTS) await page.screenshot({ path: `${process.env.LAYOUT_SHOTS}/desktop-theme-${id}-${name}.png` });
    };
    await app.open();
    await page.locator('#gear').click();
    await page.locator(`.theme-pick:has([data-theme=${id}])`).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', id);
    await look('settings');
    await app.tab('today');
    await look('first-day');
    await app.put('games', [[null, reviewedGame('g')]]);
    const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    await app.put('settings', [['reviewLog', { [yesterday]: 12 }]]);
    await page.goto('about:blank');
    await page.goto('./');
    await expect(page.getByText('From your own games')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', id);
    await look('today');

    await button('Start the course').click();
    await look('lesson');
    for (let i = 0; i < 6 && !(await page.locator('.btn.option').count()) && await button('Next').count(); i++) await button('Next').click();
    await look('lesson-question');
    await app.tab('today');
    await page.locator('.path-row').first().click();
    await expect(page.locator('.stage-row').first()).toBeVisible();
    await look('opening');

    await app.tab('today');
    await button('Start').click();
    const move = await app.arrow();
    await button('I know this, test me').click();
    await expect(button('Show answer')).toBeVisible();
    await look('question');
    await app.move(move);
    await expect(button('Easy')).toBeVisible();
    await look('answered');
    await app.tab('drill');
    await expect(button('Start lesson')).toBeVisible();
    await look('drill-page');

    await app.tab('study');
    await expect(page.locator('.map-row').first()).toBeVisible();
    await look('map');
    await button('More actions').click();
    await look('menu', { end: false });
    await page.keyboard.press('Escape');
    await page.locator('.map-row', { hasText: 'Italian' }).first().click();
    await expect(button('‹ Map')).toBeVisible();
    await look('section');
    await page.locator('.card.compact .row').first().click();
    await expect(page.locator('cg-board')).toBeVisible();
    for (let i = 0; i < 4; i++) await button('Forward').click();
    await look('chapter');
    if (await page.getByRole('tab', { name: 'Edit' }).isVisible()) { await page.getByRole('tab', { name: 'Edit' }).click(); await look('chapter-edit'); }
    await app.tab('study');
    await button('Guides').click();
    await expect(page.locator('.guide-card').first()).toBeVisible();
    await look('guides');
    await button('Open guide').first().click();
    await look('guide');
    await button('Start with the main line').click();
    for (let i = 0; i < 5; i++) await page.locator('.guide-next').click();
    await look('guide-step');
    await app.tab('study');
    await button('All openings').click();
    await expect(page.getByRole('heading', { name: '1.e4 e5 · Open Games' })).toBeVisible();
    await look('book');
    await button('Every opening').click();
    await expect(page.locator('.bk-contents')).toBeVisible();
    await look('book-contents');
    await page.locator('.bk-entry', { hasText: /^Evans Gambit/ }).first().click();
    await expect(page.locator('.bk-table')).toBeVisible();
    await look('book-table');

    await app.tab('games');
    await expect(page.locator('.list .row').first()).toBeVisible();
    await look('games');
    await page.locator('.list .row').first().click();
    await expect(page.locator('.coach-card')).toBeVisible();
    for (let i = 0; i < 8; i++) await button('Forward').click();
    await look('review');
    await app.tab('library');
    await expect(page.locator('.row').first()).toBeVisible();
    await look('library');
    await app.tab('today');
    await page.locator('.card', { hasText: 'Play a practice game' }).getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.locator('.btn.big')).toBeVisible();
    await look('game-setup');
    await page.locator('.btn.big').click();
    await expect(page.locator('cg-board')).toBeVisible();
    await look('game');
  });
}
