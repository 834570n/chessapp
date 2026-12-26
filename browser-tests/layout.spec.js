// Every screen of the app on phones: nothing cut off, overlapping, covered or needlessly
// scrolling. Each stop runs audit() (audit.js); a finding fails the test and names the screen.
// LAYOUT_SHOTS=folder also saves a picture of every stop, and THEME=id uses another theme.
import { test, expect, SANS, reviewedGame } from './fixtures.js';
import { LESSONS } from '../src/lessons.js';

test('Today and the pages of an opening', async ({ app }) => {
  await app.open();
  await app.check('today');
  await app.button('All lessons').click();
  await app.check('course');
  await app.button('‹ Today').click();
  await expect(app.page.locator('.today-card')).toBeVisible();
  await app.page.locator('.path-row').first().click();
  await expect(app.page.locator('.stage-row').first()).toBeVisible();
  await app.check('opening');
  await app.put('games', [[null, reviewedGame('g')]]);
  await app.put('settings', [['practiceGame', { opening: 'italian', level: 'even', sans: SANS.slice(0, 20) }], ['reviewLog', { [new Date().toISOString().slice(0, 10)]: 12 }]]);
  await app.page.reload();
  await expect(app.page.getByText('From your own games')).toBeVisible();
  await app.check('today-busy');
  await app.page.locator('#gear').click();
  await expect(app.button('Test engine')).toBeVisible();
  await app.check('settings');
});

test('every lesson of the course', async ({ app }) => {
  await app.open();
  for (const [i, lesson] of LESSONS.entries()) {
    if (await app.button('All lessons').count()) await app.button('All lessons').click();
    await app.page.locator('.path-row').nth(i).click();
    for (const [n, step] of lesson.steps.entries()) {
      const at = `${lesson.id}-${n + 1}`;
      await app.check(at);
      if (step.options) {
        for (const o of step.options.filter((x) => !x.ok)) await app.button(o.text).click();
        await app.check(`${at}-wrong`);
        await app.button(step.options.find((x) => x.ok).text).click();
        await app.check(`${at}-right`);
      } else if (step.answers) {
        await app.button('Hint').click();
        await app.check(`${at}-hint`);
        await app.move(await app.arrow());
        await expect(app.page.locator('.comment.right')).toBeVisible();
        await app.check(`${at}-right`);
      }
      await app.button(n + 1 < lesson.steps.length ? 'Next' : 'Finish lesson').click();
    }
    await app.check(`${lesson.id}-done`);
    await app.button('Done').click();
  }
});

test('a drill from start to end', async ({ app }) => {
  await app.open();
  await app.button('Start').click();
  let wrong = false;
  const answers = new Map(); // what the drill has taught so far, by the moves before it
  for (let i = 0; i < 40; i++) {
    await expect(app.page.locator('.play-controls .btn').first()).toBeVisible();
    if (await app.page.getByText('Session done').count()) break;
    const line = await app.page.locator('.drill-line').textContent();
    if (await app.button('Show answer').count()) {
      if (wrong) await app.check(`question-${i}`);
      else {
        wrong = true;
        // The line's first move is e4: h3 is wrong, and the engine says why.
        await app.move('h2h3');
        await expect(app.page.locator('.drill-why')).toContainText(/\w \w/, { timeout: 20000 }); // the engine's reason
        await app.check('wrong-move');
      }
      if (i < 8) {
        await app.button('Show answer').click();
        await app.check(`answer-${i}`);
      }
    } else {
      await app.check(`new-${i}`);
      answers.set(line, await app.arrow());
    }
    await app.move(answers.get(line));
    await expect(app.page.locator('.drill-info .ok')).toBeVisible();
    await app.check(`after-${i}`);
    await app.page.locator('.play-controls .btn').first().click();
    await expect(app.page.locator('.drill-info .ok')).toHaveCount(0);
  }
  await expect(app.page.getByText('Session done')).toBeVisible();
  await app.check('done');
});

test('rating a drill, the drill page and lesson mode', async ({ app }) => {
  await app.open();
  await app.button('Start').click();
  const move = await app.arrow();
  await app.button('I know this, test me').click();
  await expect(app.button('Show answer')).toBeVisible();
  await app.move(move);
  await expect(app.button('Easy')).toBeVisible();
  await app.check('rate');
  await app.tab('drill');
  await expect(app.button('Start lesson')).toBeVisible();
  await app.check('drill-page');
  await app.button('Start lesson').click();
  await expect(app.page.locator('cg-board')).toBeVisible();
  await app.check('lesson-mode');
});

test('practice games, short and long', async ({ app }) => {
  await app.open();
  await app.page.locator('.card', { hasText: 'Play a practice game' }).getByRole('button', { name: 'Play', exact: true }).click();
  await expect(app.page.locator('.btn.big')).toBeVisible();
  await app.check('setup');
  await app.page.locator('select').first().selectOption('italian');
  await app.page.locator('.btn.big').click();
  await app.check('first-move');
  await app.move('g2g4');
  await expect(app.page.locator('.practice-coach')).toContainText(/best reply|good reply|less accurate|playable/, { timeout: 30000 });
  await app.check('not-in-your-lines');
  // Games of every length, so the list of moves passes through each number of lines.
  for (const n of [4, 8, 12, 16, 22, 30, 44, SANS.length - (SANS.length % 2)]) {
    await app.tab('today');
    await app.put('settings', [['practiceGame', { opening: 'italian', level: 'even', sans: SANS.slice(0, n) }]]);
    await app.tab('today');
    await app.button('Continue').click();
    await expect(app.page.locator('.practice-moves .pair').last()).toBeVisible();
    await app.check(`game-${n}`);
    // The same game with the longest thing the coach says.
    await app.page.locator('.practice-coach .comment').evaluate((el) => {
      el.innerHTML = '<p><b class="bad">Wait. </b>Nxe5 is not in your lines. Your opening plays Bxf7+ or O-O here.</p><p>Nxe5 loses a knight for a pawn, and the position goes from a little better to clearly worse. The engine’s best reply: Nxe5 Bxf7+ Kxf7 Qh5+ g6 Qxe5.</p>';
    });
    await app.check(`game-${n}-coach`);
  }
  await app.button('Resign').click();
  await expect(app.button('Review this game')).toBeVisible();
  await app.check('finished');
});

test('mistakes from my games', async ({ app }) => {
  await app.open();
  await app.put('games', [[null, reviewedGame('g')]]);
  await app.tab('today');
  await app.button('Practise my mistakes').click();
  for (let i = 0; i < 3; i++) {
    await expect(app.button('Show answer')).toBeVisible();
    await app.check(`position-${i}`);
    await app.page.waitForTimeout(600); // the opponent's last move is shown first
    await app.button('Show answer').click();
    await app.check(`answer-${i}`);
    await app.move(await app.arrow());
    await expect(app.button('Next')).toBeVisible();
    await app.check(`after-${i}`);
    await app.button('Next').click();
  }
});

test('my games, the report and a review', async ({ app }) => {
  await app.open();
  await app.tab('games');
  await expect(app.page.getByText('No games yet.')).toBeVisible();
  await app.check('no-games');
  await app.put('games', [[null, reviewedGame('g')], [null, reviewedGame('h', { analysis: null, deviation: null })]]);
  await app.tab('games');
  await expect(app.page.locator('.row').first()).toBeVisible();
  await app.check('games');
  await app.button('Where I go wrong').click();
  await expect(app.page.getByText(/never entered your repertoire/)).toBeVisible();
  await app.check('report');
  await app.button('Games').click();
  for (const i of [0, 1]) {
    await app.page.locator('.list .row').nth(i).click();
    await expect(app.page.locator('.coach-card')).toBeVisible();
    await app.check(`review-${i}`);
    for (let k = 0; k < 14; k++) { await app.button('Forward').click(); if (k % 2) await app.check(`review-${i}-move-${k + 1}`, { end: k > 11 }); }
    await app.button('End of line').click();
    await app.check(`review-${i}-end`);
    await app.page.goBack();
    await expect(app.page.locator('.list .row').first()).toBeVisible();
  }
  await app.tab('library');
  await expect(app.page.locator('.row').first()).toBeVisible();
  await app.check('library');
  await app.page.locator('.row').first().click();
  await expect(app.page.locator('cg-board')).toBeVisible();
  await app.check('library-game');
  await app.tab('library');
  await app.page.locator('.chip', { hasText: 'Club' }).click();
  await app.check('library-club');
});

test('the opening map and chapters', async ({ app }) => {
  await app.open();
  await app.tab('study');
  await expect(app.page.locator('.map-row').first()).toBeVisible();
  await app.check('map');
  await app.button('More actions').click();
  await app.check('map-menu', { end: false });
  await app.page.keyboard.press('Escape');
  await app.page.locator('.map-row', { hasText: 'Italian' }).first().click();
  await expect(app.button('‹ Map')).toBeVisible();
  await app.check('section');
  await app.page.locator('.card.compact .row').first().click();
  await expect(app.page.locator('cg-board')).toBeVisible();
  for (const panel of ['Moves', 'Book', 'Edit']) {
    if (await app.page.getByRole('tab', { name: panel }).isVisible()) await app.page.getByRole('tab', { name: panel }).click();
    await app.check(`chapter-${panel}`);
  }
  for (let i = 0; i < 6; i++) await app.button('Forward').click();
  await app.check('chapter-move');
  for (const set of ['White', 'Black', 'Ideas', 'Main lines']) {
    await app.tab('study');
    await app.page.locator('.chip', { hasText: new RegExp(`^${set}$`) }).click();
    await expect(app.page.locator('.list .row').first()).toBeVisible();
    await app.check(`list-${set}`);
  }
  await app.button('Free board').click();
  await expect(app.page.locator('cg-board')).toBeVisible();
  await app.check('free-board');
  await app.button('Save to chapter…').click();
  await app.check('save-to-chapter');
  await app.button('More actions').click();
  await app.page.getByRole('menuitem', { name: 'Paste FEN or PGN…' }).click();
  await app.check('paste');
  await app.button('More actions').click();
  await app.page.getByRole('menuitem', { name: 'Set up a position…' }).click();
  await app.check('set-up-position');
});

test('the guides, move by move', async ({ app }) => {
  await app.open();
  await app.tab('study');
  await app.button('Guides').click();
  await expect(app.page.locator('.guide-card').first()).toBeVisible();
  await app.check('guides');
  await app.button('Open guide').first().click();
  await app.check('guide');
  await app.button('Start with the main line').click();
  for (let i = 0; i < 60; i++) {
    await app.check(`step-${i}`, { end: i % 10 === 0 });
    const next = app.page.locator('.guide-next');
    if (!/^Next:/.test(await next.textContent())) break;
    await next.click();
  }
});

test('all openings', async ({ app }) => {
  await app.open();
  await app.tab('study');
  await app.button('All openings').click();
  await expect(app.page.locator('.bk-card').first()).toBeVisible();
  await app.check('main-openings');
  await app.button('Every opening').click();
  await expect(app.page.locator('.bk-contents')).toBeVisible();
  await app.check('contents');
  await app.page.getByLabel('Search every opening').fill('sicilian');
  await app.check('search');
  await app.page.getByLabel('Search every opening').fill('');
  for (const name of [/^Evans Gambit/, /^Sicilian/, /^King’s Indian|^King's Indian/]) {
    await app.page.locator('.bk-entry', { hasText: name }).first().click();
    await expect(app.page.locator('.bk-table')).toBeVisible();
    await expect(app.page.locator('.bk-next-mv').first()).toBeVisible();
    await expect(app.page.locator('.bk-game').first()).toBeAttached();
    await app.check(`table-${name.source.slice(1, 6)}`);
    if (await app.page.locator('.bk-keys .chip').count()) {
      await app.page.locator('.bk-keys .chip').first().click();
      await app.check(`table-${name.source.slice(1, 6)}-key`);
    }
    await app.page.locator('.bk-game').first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await app.page.locator('.bk-game').first().click();
    await app.check(`table-${name.source.slice(1, 6)}-game`);
    await app.page.locator('.bk-table thead button').last().click();
    await app.check(`table-${name.source.slice(1, 6)}-last`);
    if (await app.page.locator('.bk-panel').evaluate((el) => getComputedStyle(el).position === 'sticky' && innerWidth < 900)) {
      await app.page.locator('.bk-board-box').click();
      await app.check(`table-${name.source.slice(1, 6)}-large`);
    }
    await app.button('‹ All openings').click();
    await expect(app.page.locator('.bk-contents')).toBeVisible();
  }
});
