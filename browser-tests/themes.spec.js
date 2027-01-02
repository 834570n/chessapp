// Every theme on the main screens, on a phone and on a desktop: text that can be read, nothing cut
// off or covered, and the choice remembered.
import { test, expect, FIRST_LINE, lineMoves, reviewedGame } from './fixtures.js';
import { contrast } from './contrast.js';
import { THEME_IDS } from '../src/themes/ids.js';
import { SQUARES, trackPieces, turned } from '../src/vision.js';

// A new player sees the first screen in the theme of the device, and is asked about a starred opening in it.
test('the first screen and a star’s question in every theme', async ({ app }) => {
  test.setTimeout(150000);
  const { page, button } = app;
  const look = async (name) => { expect.soft(await page.evaluate(contrast), name).toEqual([]); await app.check(name); };
  const all = async (name) => {
    for (const id of THEME_IDS) { await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, id); await look(`${name} ${id}`); }
  };
  await page.goto('./');
  await expect(button('Start with these 3')).toBeVisible({ timeout: 20000 });
  await all('start');
  await page.locator('[data-pick=e5]').click();
  await button('Start with these 2').click();
  await expect(page.locator('.today-card')).toBeVisible({ timeout: 20000 });
  await app.tab('study');
  await page.locator('.map-row', { hasText: 'Scotch Game' }).locator('.star').click();
  await expect(button('Add to my plan')).toBeVisible();
  await all('star-asks');
});

for (const id of THEME_IDS) {
  test(`theme ${id}`, async ({ app, phone }) => {
    test.setTimeout(150000);
    const { page, button } = app;
    const look = async (name, opts) => {
      const unreadable = await page.evaluate(contrast);
      if (process.env.LAYOUT_SHOTS) for (const f of unreadable) console.log(`${id} | ${name} | ${f}`);
      expect.soft(unreadable, `${id}, ${name}`).toEqual([]);
      await app.check(name, opts);
    };
    await app.open();
    await page.locator('#gear').click();
    await page.locator(`.theme-pick:has([data-theme=${id}])`).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', id);
    await look('settings');
    await app.tab('today');
    await expect(page.locator('.also-games')).toBeVisible();
    await look('first-day');
    await app.put('games', [[null, reviewedGame('g')]]);
    const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    const lastWeek = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    const ongoing = { at: Date.now(), games: [{ url: 'https://lichess.org/a', opponent: 'ann', mine: true, moveBy: Date.now() + 5e6 }] };
    await app.put('settings', [['reviewLog', { [yesterday]: 12, [lastWeek]: 12 }], ['ongoingGames', ongoing]]);
    await page.goto('about:blank');
    await page.goto('./');
    await expect(page.locator('.also-games')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', id);
    await look('today');

    await app.row('My plan').click();
    await expect(page.getByRole('heading', { name: 'My plan' })).toBeVisible();
    await look('plan');
    await button('Weekly checkpoint').click();
    await expect(page.getByRole('heading', { name: 'What you did' })).toBeVisible();
    await look('checkpoint');
    await app.tab('today');
    await page.locator('.day-step', { hasText: 'Puzzles' }).click();
    await expect(button('Hint')).toBeEnabled();
    await button('Hint').click();
    await look('puzzle');
    await button('Show the move').click();
    await app.move(await app.arrow());
    await expect(page.locator('.drill-feedback .ok, .btn.accent').first()).toBeVisible();
    await look('puzzle-right');
    await app.tab('today');
    await page.locator('.day-step', { hasText: 'Lesson' }).click();
    await look('lesson');
    for (let i = 0; i < 6 && !(await page.locator('.btn.option').count()) && await button('Next').count(); i++) await button('Next').click();
    await look('lesson-question');
    await app.tab('today');
    await app.row('My plan').click();
    await page.locator('.path-row').first().click();
    await expect(page.locator('.opening-lines .path-row').first()).toBeVisible();
    await look('opening');

    await app.tab('today');
    await button(/^(Start|Continue)$/).click(); // a puzzle of one move counts as a start
    await expect(page.locator('.line-kicker')).toBeVisible();
    await look('line-intro');
    await button('Start').click();
    await app.asked();
    await app.move(lineMoves(FIRST_LINE)[0]);
    await app.asked(/f3/);
    await look('line-learn');
    await app.move(lineMoves(FIRST_LINE)[2]);
    await app.asked(/c4/);
    await look('line-notes');
    await app.tab('today');
    // The end of a line: all of it known, played from memory with one mistake.
    const known = 'Fried Liver: the king steps back, 7...Ke8'; // your lines fork at its fourth move
    const all = lineMoves(known).filter((_, i) => i % 2 === 0);
    await app.learned(known);
    await app.row('My plan').click();
    await page.locator('.path-row').first().click();
    await page.locator('.opening-lines .path-row', { hasText: known }).click();
    await button('From memory').click();
    for (const [i, m] of all.entries()) {
      await app.asked(/What do you play\?$/);
      if (i === 3) { await expect(page.locator('.line-fork')).toBeVisible(); await look('line-fork'); }
      if (i === 1) {
        await app.move('h2h3');
        await expect(page.locator('.line-text .bad')).toBeVisible();
        await look('line-wrong');
        await page.waitForTimeout(500);
      }
      await app.move(m);
      await expect(page.locator('.line-ask .ok')).toBeVisible();
      if (i === 1) { await look('line-right'); await button('Go on').click(); }
    }
    await button('Go on').click();
    await app.asked(/What do you play\?$/);
    await app.move(all[1]);
    await expect(page.locator('.line-game')).toBeVisible();
    await expect(page.locator('.confetti')).toHaveCount(0);
    await look('line-learned');
    await app.tab('drill');
    await expect(app.row('Puzzles')).toBeVisible();
    await look('drill-page');
    await app.row('One opening').click();
    await expect(button('Play through')).toBeVisible();
    await look('drill-one');
    await app.tab('drill');

    await app.row('Visualization').click();
    await expect(page.getByRole('heading', { name: 'The way there' })).toBeVisible();
    await look('vision');
    await page.locator('.path-row', { hasText: 'Follow the moves' }).click();
    await button('First move').click();
    await look('vision-move');
    const sans = [await page.locator('.vision-big').textContent()];
    while (!await button('I have it').count()) { await button('Next move').click(); sans.push(await page.locator('.vision-big').textContent()); }
    await button('I have it').click();
    const { pieces } = trackPieces(sans);
    await app.tapSquare(SQUARES.find((sq) => !pieces.some((p) => p.square === sq || p.square === turned(sq)))); // no piece there: a wrong answer
    await expect(button('Go on')).toBeVisible();
    await look('vision-answer');
    await app.tab('drill');
    await app.row('Visualization').click();
    await page.locator('.path-row', { hasText: 'Piece routes' }).click();
    await expect(page.locator('.vision-ask')).toHaveText(/^Knight/);
    await look('vision-route');
    await app.tab('drill');
    await app.row('Visualization').click();
    await page.locator('.path-row', { hasText: 'Light or dark?' }).click();
    await expect(page.locator('.vision-ask')).toBeVisible();
    await button('Start').click();
    for (let i = 0; i < 10; i++) { const at = await page.locator('.vision-big').textContent(); await button('Dark').click(); if (i === 4) await look('vision-colour'); if (i < 9) await expect(page.locator('.vision-big')).not.toHaveText(at); }
    await button('Finish').click();
    await expect(page.getByRole('heading', { name: /Set done|All clear/ })).toBeVisible();
    await look('vision-done');
    await app.tab('drill');
    await page.locator('.mode').last().click();
    await expect(page.locator('.challenge .line-ask b')).toBeVisible();
    await look('challenge');
    await button('Stop').click();
    await expect(page.locator('.big-score')).toBeVisible();
    await look('challenge-over');

    await app.knowOpening('italian');
    await app.put('settings', [['bests', { run: 27 }], ['exams', { kid: { passes: [1, 2] }, french: { passes: [1, 2, 3] } }]]);
    await app.tab('today');
    await app.row('Progress').click();
    await expect(page.locator('.milestone .run').first()).toBeVisible();
    await look('achievements');
    await page.locator('[data-page=now]').click();
    await look('week');
    await page.locator('[data-page=rewards]').click();
    await page.locator('[data-unlock=parchment]').click();
    await look('rewards');
    await page.locator('[data-unlock=board-own]').click();
    await page.locator('[data-page=openings]').click();
    await look('progress');
    await button('Take the exam').click();
    await look('exam-intro');
    await button('Start exam').click();
    await expect(page.locator('.line-ask')).toHaveText('Your move');
    await app.move('h2h3');
    await expect(page.locator('.line-ask .bad')).toBeVisible();
    await look('exam-miss');
    await button('Stop').click();
    await look('exam-over');

    await app.tab('study');
    await expect(page.locator('.map-row').first()).toBeVisible();
    await look('map');
    await button('Edit').click();
    await expect(page.locator('.fav-row').first()).toBeVisible();
    await look('favorites');
    await button('‹ Done').click();
    await expect(page.locator('.map-row').first()).toBeVisible();
    await button('Test my memory').click();
    await look('recall');
    await button('Show answer').click();
    await look('recall-answer');
    await app.tab('study');
    await button('More actions').click();
    await look('menu', { end: false });
    await page.keyboard.press('Escape');
    await page.locator('.map-row', { hasText: 'Italian' }).first().click();
    await expect(button('‹ Map')).toBeVisible();
    await look('section');
    await page.locator('.ln-item.started > .ln-row').first().click();
    await page.locator('.ln-kids .ln-item.started > .ln-row').first().click();
    await look('lines');
    await page.locator('.card.compact .row').first().click();
    await expect(page.locator('cg-board')).toBeVisible();
    for (let i = 0; i < 4; i++) await button('Forward').click();
    // The explorer starts a moment after the last move and is dimmed until it has its answer.
    const lit = () => page.locator('.ex-body').evaluateAll((l) => l.every((e) => getComputedStyle(e).opacity === '1'));
    await expect.poll(async () => { const before = await lit(); await page.waitForTimeout(400); return before && await lit(); }).toBe(true);
    await look('chapter');
    if (await page.getByRole('tab', { name: 'Edit' }).isVisible()) { await page.getByRole('tab', { name: 'Edit' }).click(); await look('chapter-edit'); }
    await app.tab('study');
    await button('Free board').click();
    for (const move of ['1.e4', '1…e5', '2.Nf3', '2…Nc6', '3.Bc4', '3…Nf6']) await app.branch(move);
    await expect(page.locator('.br-row.joins')).toBeVisible();
    await expect(page.locator('.br-yours').first()).toBeVisible();
    await look('branches');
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
    await app.tab('drill');
    await app.row('The ladder').click();
    await expect(page.locator('.rungs')).toBeVisible();
    await look('ladder');
    await app.tab('drill');
    await app.row('Practice game').click();
    await expect(page.locator('.btn.big')).toBeVisible();
    await look('game-setup');
    await page.locator('.btn.big').click();
    await expect(page.locator('cg-board')).toBeVisible();
    await look('game');
    await app.put('settings', [['practiceGame', { ladder: 800, next: 800, side: 'white', sans: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5'], blind: false, peeks: 0 }]]);
    await app.tab('today');
    await app.row('Finish your game').click();
    await button('Analyze').click();
    await app.move('b2b4');
    await expect(page.locator('.practice-moves .mv.try')).toBeVisible();
    await look('game-analysis');
  });
}

// The bar of tabs: on every page the lit tab keeps its place, with its icon and name centred, and
// a highlight with a background of its own reaches the bottom of the bar.
test('the lit tab lines up on every page', async ({ app, phone }) => {
  const { page } = app;
  await app.open();
  for (const id of THEME_IDS) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, id);
    for (const tab of ['today', 'study', 'drill', 'games', 'library']) {
      await app.tab(tab);
      const off = await page.evaluate((mobile) => {
        const bar = document.getElementById('tabs').getBoundingClientRect();
        const tabs = [...document.querySelectorAll('#tabs button')];
        const mid = (r) => r.left + r.width / 2;
        const found = [];
        for (const b of tabs) {
          const r = b.getBoundingClientRect();
          const name = b.textContent;
          if (mobile) for (const part of ['svg', '.tl']) if (Math.abs(mid(b.querySelector(part).getBoundingClientRect()) - mid(r)) > 0.6) found.push(`${name}: ${part} off centre`);
          if (mobile && Math.abs(r.width - tabs[0].getBoundingClientRect().width) > 0.6) found.push(`${name}: another width`);
          if (Math.abs(b.querySelector('.tl').getBoundingClientRect().top - tabs[0].querySelector('.tl').getBoundingClientRect().top) > 0.6) found.push(`${name}: another height`);
          const lit = b.classList.contains('active') && getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)';
          if (mobile && lit && Math.abs(r.bottom - bar.bottom) > 0.6) found.push(`${name}: highlight stops short of the bottom`);
        }
        return found;
      }, phone.mobile !== false);
      expect.soft(off, `${id}, ${tab}`).toEqual([]);
    }
  }
});
