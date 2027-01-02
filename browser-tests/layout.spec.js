// Every screen of the app on phones: nothing cut off, overlapping, covered or needlessly
// scrolling. Each stop runs audit() (audit.js); a finding fails the test and names the screen.
// LAYOUT_SHOTS=folder also saves a picture of every stop, and THEME=id uses another theme.
import { readFileSync } from 'node:fs';
import { test, expect, SANS, FIRST_LINE, lineMoves, reviewedGame } from './fixtures.js';
import { THEME_IDS } from '../src/themes/ids.js';
import { LESSONS } from '../src/lessons.js';
import { learnStages } from '../src/lineRun.js';
import { isLight, onDiagonal, trackPieces, turned } from '../src/vision.js';

const day = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

test('a new player’s first choice, and their plan', async ({ app }) => {
  await app.page.goto('./');
  await expect(app.button('Start with these 3')).toBeVisible({ timeout: 20000 });
  await app.check('start');
  await app.button('How to read moves').click();
  await expect(app.page.getByRole('dialog')).toContainText('The knight goes to f3');
  await app.check('notation');
  await app.button('Close').click();
  await app.page.locator('[data-pick=e5]').click();
  await expect(app.button('Start with these 2')).toBeVisible();
  await app.button('Choose from every opening').click();
  await expect(app.button('Take it all')).toBeVisible();
  await app.check('start-every');
  for (const name of [/Italian Game You/, /Ruy Lopez/]) await app.page.getByRole('checkbox', { name }).click();
  await app.check('start-picked');
  await app.button('Start learning').click();
  await expect(app.page.locator('.today-card')).toBeVisible({ timeout: 20000 });
  await app.check('today-chosen');
  await app.row('My plan').click();
  await expect(app.page.locator('.more-openings')).toBeVisible();
  await app.check('plan-chosen');
  await app.tab('study');
  await expect(app.page.locator('.focus-row')).toBeVisible();
  await app.check('openings-chosen');
  // A star on an opening that is not in the plan asks whether to learn it.
  const star = app.page.locator('.map-row', { hasText: 'Scotch Game' }).locator('.star');
  await star.click();
  await expect(app.button('Add to my plan')).toBeVisible();
  await expect(app.page.locator('.focus-card', { hasText: 'Scotch Game' })).toContainText('Not in your plan');
  await app.check('star-asks');
  await app.button('Add to my plan').click();
  await expect(app.page.locator('.focus-card', { hasText: 'Scotch Game' })).toContainText('moves learned');
  await app.page.locator('.map-row', { hasText: 'Italian Game' }).first().click();
  await app.button('In my openings').click();
  await expect(app.button('Add to my openings')).toBeVisible();
  await app.button('Add to my openings').click();
  await expect(app.button('Add to my plan')).toBeVisible(); // as Black, which is not in the plan
  await app.check('section-asks');
  await app.button('Just keep it handy').click();
  await expect(app.page.locator('.learn-too')).toHaveCount(0);
});

test('my openings: taking off, putting back and moving them', async ({ app }) => {
  const { page } = app;
  await app.open();
  await app.tab('study');
  await app.button('Edit').click();
  const rows = page.locator('[data-fav]');
  await expect(rows).toHaveCount(4);
  await app.check('favorites');
  await app.button('Move Evans Gambit up').click();
  await expect(rows.first()).toContainText('Evans Gambit');
  await page.locator('[data-fav=kid] .star').click();
  await expect(rows).toHaveCount(3);
  await page.locator('.fav-row:not([data-fav])', { hasText: 'Indian Def' }).locator('.star').click();
  await expect(rows).toHaveCount(4);
  await app.button('‹ Done').click();
  await expect(page.locator('.focus-card .fc-name')).toHaveText([/^Evans/, /^Fried/, /^Dubov/, /Indian/]);
  await app.button('Edit').click();
  await expect(rows).toHaveCount(4);
  while (await rows.count()) { const n = await rows.count(); await rows.first().locator('.star').click(); await expect(rows).toHaveCount(n - 1); }
  await app.check('favorites-none');
  await app.button('‹ Done').click();
  await expect(page.locator('.my-none')).toBeVisible();
  await app.check('map-no-favorites');
});

test('a new player brings their own lines, and learns those', async ({ app }) => {
  const { page } = app;
  await page.goto('./');
  await app.button('Choose from every opening').click({ timeout: 20000 });
  await app.button('Bring my lines').click({ timeout: 20000 });
  await app.check('import');
  await page.getByLabel('Moves or study link').fill('https://lichess.org/study/8rTFQ9UE');
  await app.button('Continue').click(); // no outside services in these checks
  await expect(page.getByRole('alert')).toHaveText(/Could not reach Lichess/);
  await app.check('import-problem');
  await page.getByLabel('Moves or study link').fill('[Event "My Scotch: with quite a long name for one chapter"]\n[Orientation "white"]\n\n1. e4 e5 2. Nf3 Nc6 3. d4 exd4 (3... d6 4. d5) 4. Nxd4 Ke6 *\n\n[Event "Caro-Kann"]\n\n1. e4 c6 2. d4 d5 *');
  await app.button('Continue').click();
  await expect(page.getByRole('checkbox')).toHaveCount(2);
  await app.check('import-found');
  await page.getByRole('checkbox', { name: /Caro-Kann/ }).click();
  await app.button('Learn these 2 lines').click();
  await expect(page.locator('.today-card')).toBeVisible();
  await app.check('import-today');
  await app.row('My plan').click();
  await expect(page.locator('.plan-stage.now')).toContainText('Your own lines');
  await app.check('import-plan');
  await app.tab('today');
  await page.locator('[data-step=line]').click();
  await expect(page.locator('.line-screen')).toContainText('My Scotch');
  await app.check('import-lesson');
});

test('reporting a problem from Settings, with the lesson you came from', async ({ app }) => {
  const { page } = app;
  await app.open();
  await app.button('Start').click();
  await expect(page.locator('.line-kicker')).toBeVisible();
  await page.locator('[data-back]').click(); // Settings is not in reach from a lesson on a phone
  await expect(page.locator('.today-card')).toBeVisible();
  await page.locator('#gear').click();
  await app.button('Report a problem').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await app.check('report');
  await page.getByLabel('What happened?').fill('This explanation is about another move.');
  await page.locator('.report-box summary').click();
  await expect(page.locator('.report-box li', { hasText: /Position: \S+\// })).toBeVisible();
  await app.check('report-lesson');
  await page.evaluate(() => { window.open = (url) => { window.opened = url; }; });
  await app.button('Continue on GitHub').click();
  const url = new URL(await page.evaluate(() => window.opened));
  expect(url.hostname + url.pathname).toBe('github.com/834570n/chessapp/issues/new');
  expect(url.searchParams.get('title')).toBe('Wrong move or text: This explanation is about another move.');
  expect(url.searchParams.get('body')).toMatch(/- Page: today[^]*- Last board: drill[^]*- Position: /);
  await expect(page.locator('.report-box')).toHaveCount(0);
});

test('Today and the pages of an opening', async ({ app }) => {
  await app.open();
  await app.check('today');
  await app.row('My plan').click();
  await expect(app.page.getByRole('heading', { name: 'My plan' })).toBeVisible();
  await app.check('plan');
  await app.page.getByRole('radio', { name: '40 minutes' }).click();
  await expect(app.page.getByRole('radio', { name: '40 minutes' })).toHaveAttribute('aria-checked', 'true');
  await app.button('All lessons').click();
  await app.check('course');
  await app.button('‹ Today').click();
  await expect(app.page.locator('.today-card')).toBeVisible();
  await app.row('My plan').click();
  await app.page.locator('.path-row').first().click();
  await expect(app.page.locator('.opening-lines .path-row').first()).toBeVisible();
  await app.check('opening');
  await app.put('games', [[null, reviewedGame('g')]]);
  await app.put('settings', [['practiceGame', { opening: 'italian', level: 'even', sans: SANS.slice(0, 20) }], ['reviewLog', { [day()]: 12 }]]);
  await app.page.reload();
  await expect(app.row('Finish your game')).toBeVisible();
  await app.check('today-busy');
  // A day that is done, with a game to look at.
  const now = Date.now();
  await app.put('games', [[null, reviewedGame('new', { analysis: null, endTime: now })]]);
  const ongoing = { at: now, games: [{ url: 'https://lichess.org/a', opponent: 'averyveryverylongusername', mine: true, moveBy: now + 5e6 }, { url: 'https://lichess.org/b', opponent: 'ann', mine: false, moveBy: 0 }] };
  const before = Object.fromEntries(Array.from({ length: 70 }, (_, i) => [day(now - i * 864e5), 12]));
  await app.put('settings', [['reviewLog', before], ['ongoingGames', ongoing], ['practiceGame', null], ['lessonsDone', { roles: now }], ['planLog', { [day()]: { lines: 1, puzzles: 12, vision: 1 } }]]);
  await app.page.reload();
  await expect(app.page.getByRole('heading', { name: 'Done for today' })).toBeVisible();
  await expect(app.page.locator('.also-ongoing')).toBeVisible();
  await app.check('today-done');
  await app.row('Weekly checkpoint').click();
  await expect(app.page.getByRole('heading', { name: 'What you did' })).toBeVisible();
  await app.check('checkpoint-week');
  await app.button('‹ Today').click();
  await expect(app.row('Weekly checkpoint')).toHaveCount(0);
  await app.row('Monthly checkpoint').click();
  await app.check('checkpoint-month');
  await app.button('‹ Today').click();
  await expect(app.page.locator('.also-checkpoint')).toHaveCount(0);
  await app.row('My plan').click();
  await expect(app.page.getByRole('heading', { name: 'My plan' })).toBeVisible();
  await app.check('plan-busy');
  await app.button('‹ Today').click();
  await app.page.locator('#gear').click();
  await expect(app.button('Export backup')).toBeVisible();
  await app.check('settings');
  await app.button('Advanced').click();
  await expect(app.button('Test engine')).toBeVisible();
  await app.check('settings-advanced');
});

// iOS pushes a home-screen app up by the status bar's height when the phone is turned back upright.
// Test browsers do not, so this does it for them, twice, as the real one settles in steps.
test('turning the phone and back leaves the page where it was', async ({ app, phone }) => {
  const { page } = app;
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true });
    window.addEventListener('resize', () => { if (innerHeight > innerWidth) for (const ms of [0, 250]) setTimeout(() => { window.pushed = (window.pushed || 0) + 1; window.scrollBy(0, 59); }, ms); });
  });
  const [short, long] = [phone.width, phone.height].sort((a, b) => a - b);
  await page.setViewportSize({ width: short, height: long });
  await app.open();
  await app.tab('study');
  await expect(page.locator('.map-row').first()).toBeVisible(); // a slow machine takes a moment
  // By hand: from the first touch on, the page is yours, also while a turn is still settling.
  const drag = (y) => page.evaluate((to) => { document.body.dispatchEvent(new Event('touchmove', { bubbles: true })); window.scrollTo(0, to); }, y);
  for (const y of [0, 300]) {
    await drag(y);
    await page.waitForTimeout(300);
    const before = await page.evaluate(() => { window.pushed = 0; return document.querySelector('main > *').getBoundingClientRect().top; });
    await page.setViewportSize({ width: long, height: short });
    await page.waitForTimeout(400);
    await page.setViewportSize({ width: short, height: long });
    await expect.poll(() => page.evaluate(() => window.pushed)).toBe(2);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(y);
    expect(await page.evaluate(() => document.querySelector('main > *').getBoundingClientRect().top)).toBeCloseTo(before, 0);
  }
  // Scrolling by hand afterwards is left alone.
  await drag(500);
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => window.scrollY)).toBe(500);
});

test('every lesson of the course', async ({ app }) => {
  await app.open();
  await app.row('My plan').click();
  await app.button('All lessons').click();
  for (const [i, lesson] of LESSONS.entries()) {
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

test('a new line from start to end', async ({ app }) => {
  test.setTimeout(150000);
  const { page, button } = app;
  const moves = lineMoves(FIRST_LINE);
  const mine = moves.filter((_, i) => i % 2 === 0);
  await app.open();
  await button('Start').click();
  await expect(page.locator('.line-kicker')).toContainText('New line');
  await app.check('intro');
  await button('Start').click();
  // Each move with its reason, a handful at a time; then those moves again.
  let i = 0;
  const stages = learnStages(mine.map((_, k) => ({ ply: 2 * k + 1, seen: false }))).filter((s) => s.kind === 'learn');
  for (const { moves: steps } of stages) {
    const part = steps.filter((m) => m.how === 'learn').map((m) => moves[m.ply - 1]);
    for (const m of part) {
      await app.asked(/^(Play|Take|Castle)/);
      await app.check(`learn-${i}`);
      if (i === 2) {
        await button('Look back').click();
        await app.check('look-back');
        await button('Forward').click();
        await app.move('h2h3');
        await expect(page.locator('.line-ask')).toContainText('That was h3');
        await app.check('learn-wrong');
        await page.waitForTimeout(500);
      }
      await app.move(m);
      await expect(button('Hint')).toBeDisabled();
      i++;
    }
    if (i === mine.length) break;
    // The explanations stay until you go on.
    await expect(page.locator('.line-ask')).toHaveText(/^Now you/);
    await expect(page.locator('.line-note')).toHaveCount(part.length);
    await app.check('now-you');
    await button('Go on').click();
    await expect(page.locator('.line-note')).toHaveCount(0);
    for (const m of part) { await app.asked(/What do you play\?$/); await app.move(m); await expect(page.locator('.line-ask .ok')).toBeVisible(); }
  }
  await expect(page.locator('.line-ask')).toHaveText(/^From memory/);
  await app.check('from-memory');
  await button('Go on').click();
  for (const [k, m] of mine.entries()) {
    await app.asked(/What do you play\?$/);
    await app.check(`memory-${k}`);
    if (k === 1) {
      await app.move('h2h3');
      await expect(page.locator('.line-text .bad')).toContainText('h3 isn’t the move here');
      await expect(page.locator('.line-text')).toContainText(/\w \w/, { timeout: 20000 });
      await expect(page.getByText('Checking h3')).toHaveCount(0, { timeout: 20000 });
      await app.check('wrong-move');
      await button('Hint').click();
      await app.check('hint');
      await button('Hint').click();
      expect(await app.arrow()).toBe(m);
      await app.check('arrow');
    }
    await app.move(m);
    await expect(page.locator('.line-ask .ok')).toBeVisible();
    await app.check(`after-${k}`);
    if (k === 1) await button('Go on').click();
  }
  await expect(page.locator('.line-ask')).toHaveText(/^Once more/);
  await app.check('once-more');
  await button('Go on').click();
  await app.asked(/What do you play\?$/);
  await app.move(mine[1]);
  await expect(page.getByRole('heading', { name: 'Line learned' })).toBeVisible();
  await expect(page.locator('.confetti')).toHaveCount(0);
  await app.check('learned');
  // The same with one of the longest texts a line ends with.
  await page.locator('.line-text p:not(.reward-note)').nth(1).evaluate((el) => { el.textContent = 'White has regained the pawn with check. The engine calls it roughly level, but Black’s king is still in the centre, so White has the easier game to play.'; });
  await app.check('learned-long');
  await page.locator('.line-game').click();
  await app.check('master-game');
  for (let k = 0; k < 6; k++) await button('Forward').click();
  await app.check('master-game-later');
  await button('Back to line').click();
  await expect(button('Next: Fundamentals')).toBeVisible();
  await button('Another line').click();
  await expect(page.locator('.line-kicker')).toContainText('New line');
  await app.check('next-intro');
});

// Reloading is what an iPhone does to an app it closed in the background.
test('a line and a lesson go on where they were left', async ({ app }) => {
  const { page, button } = app;
  const mine = lineMoves(FIRST_LINE).filter((_, i) => i % 2 === 0);
  const reopen = async () => { await page.goto('about:blank'); await page.goto('./'); await expect(page.locator('.today-card')).toBeVisible({ timeout: 20000 }); };
  const left = () => expect(button('Hint')).toBeDisabled();
  await app.open();
  await button('Start').click();
  await button('Start').click();
  for (const m of mine.slice(0, 3)) { await app.asked(/^(Play|Take|Castle)/); await app.move(m); await left(); }
  await app.asked(/^(Play|Take|Castle)/);
  await reopen();
  await expect(page.getByRole('heading', { name: 'Finish your line' })).toBeVisible();
  await app.check('today-unfinished-line');
  await button('Continue').click();
  await app.asked(/^(Play|Take|Castle)/);
  await expect(page.locator('.line-note')).toHaveCount(4); // what you had read is still there
  await app.check('line-resumed');
  await app.move(mine[3]);
  await left();
  await app.tab('drill');
  await app.check('drill-unfinished-line');
  await button('Finish your line').click();
  await app.asked(/^(Play|Take|Castle)/);
  await app.move(mine[4]);
  await left();
  await app.tab('drill');
  await button('Learn a new line').click();
  await expect(page.locator('.line-text')).toContainText('You were in the middle of this line.');
  await app.check('line-go-on');
  await button('Start again').click();
  await app.asked(/^(Play|Take|Castle)/);
  await expect(page.locator('.line-note')).toHaveCount(1);
  // A lesson of the fundamentals course opens at its step.
  await app.tab('today');
  await page.locator('[data-step=lesson]').click();
  await button('Next').click();
  await expect(page.locator('.lesson-dots')).toHaveAttribute('aria-label', /^Step 2 /);
  await expect.poll(() => app.setting('unfinishedLesson')).toMatchObject({ step: 1 }); // written just after it is shown
  await reopen();
  await page.locator('[data-step=lesson]').click();
  await expect(page.locator('.lesson-dots')).toHaveAttribute('aria-label', /^Step 2 /);
});

test('a line is reviewed as a whole, and a new one follows', async ({ app }) => {
  const { page, button } = app;
  await app.open();
  await button('Start').click(); // adds the moves of the line to the drills
  await button('Start').click();
  await app.asked();
  await app.learned(FIRST_LINE);
  await app.cards('due');
  await app.tab('today');
  await expect(page.locator('.today-card')).toBeVisible();
  await app.check('today-reviews');
  await button('Start').click();
  // No arrow or circle may show, not even for a moment.
  await page.evaluate(() => {
    window.drawn = [];
    new MutationObserver(() => { for (const el of document.querySelectorAll('.cg-shapes line, .cg-shapes circle')) window.drawn.push(el.outerHTML); }).observe(document.querySelector('main'), { childList: true, subtree: true });
  });
  // Nothing names the line, whose name has moves in it, until it is over.
  for (const m of lineMoves(FIRST_LINE).filter((_, i) => i % 2 === 0)) { await app.asked(/What do you play\?$/); await expect(page.locator('.play-title')).toHaveText('Review'); await expect(page.locator('main')).not.toContainText(FIRST_LINE); await app.move(m); await expect(page.locator('.line-ask .ok')).toBeVisible(); }
  expect(await page.evaluate(() => window.drawn)).toEqual([]);
  await expect(page.getByRole('heading', { name: 'Remembered' })).toBeVisible();
  await expect(page.locator('.play-title')).toHaveText(FIRST_LINE);
  await app.check('remembered');
  await button('Now a new line').click();
  await expect(page.locator('.line-kicker')).toContainText('New line');
});

test('another move of your repertoire is no mistake in a review, and does not get you the answer', async ({ app }) => {
  const { page, button } = app;
  await app.open();
  const line = 'Quiet 4.d3: Black opens the game: 4...d5'; // 4.Ng5 is yours too
  const mine = lineMoves(line).filter((_, i) => i % 2 === 0);
  await app.row('My plan').click();
  await page.locator('.path-row').first().click();
  await page.locator('.opening-lines .path-row', { hasText: line }).click();
  await button('Start').click(); // makes the drill cards of all its moves
  await app.asked();
  await app.learned(line);
  await app.cards('due');
  const ask = page.locator('.line-ask');
  const toTheFork = async () => { for (const m of mine.slice(0, 3)) { await app.asked(/What do you play\?$/); await app.move(m); await expect(ask.locator('.ok')).toBeVisible(); } };
  const other = async (state) => {
    await app.move('f3g5');
    await expect(ask).toHaveText('Ng5 is in your repertoire too, but this line goes another way. What else do you play here?');
    await expect(page.locator('.cg-shapes line')).toHaveCount(0);
    await app.check(state);
    await page.waitForTimeout(500); // the knight goes back
  };
  await app.tab('drill');
  await button(/^Review \d+ moves/, false).click();
  await toTheFork();
  await app.asked(/This line uses one\. What do you play\?$/);
  await app.check('fork');
  await other('fork-other');
  await other('fork-other-again');
  await app.move(mine[3]);
  await expect(ask.locator('.ok')).toBeVisible();
  for (const m of mine.slice(4)) { await app.asked(/What do you play\?$/); await app.move(m); await expect(ask.locator('.ok')).toBeVisible(); }
  await button('Finish').click();
  await expect(page.locator('.finish-stats')).toContainText('9/9'); // Ng5 was no mistake
  // The same against the clock.
  await app.tab('drill');
  await page.locator('.mode').click();
  for (const m of mine.slice(0, 3)) { await expect(ask).toHaveText('Your move'); await app.move(m); await expect(ask.locator('.ok')).toBeVisible(); }
  await expect(ask).toHaveText('Your move');
  await other('run-other');
  await app.move(mine[3]);
  await expect(ask.locator('.ok')).toBeVisible();
});

// In the looks with artwork a character stands at the end of a session, where the screen is fullest.
for (const look of ['blocks', 'poster', 'neon', 'cafe']) test(`a session of reviews ends with how it went, in ${look}`, async ({ app }) => {
  const { page, button } = app;
  await page.addInitScript((id) => localStorage.setItem('theme', id), look);
  await app.open();
  await button('Start').click();
  await button('Start').click();
  await app.asked();
  await app.learned(FIRST_LINE);
  await app.cards('due');
  await app.tab('drill');
  await button(/^Review \d+ moves/, false).click();
  for (const m of lineMoves(FIRST_LINE).filter((_, i) => i % 2 === 0)) { await app.asked(/What do you play\?$/); await app.move(m); await expect(page.locator('.line-ask .ok')).toBeVisible(); }
  await button('Finish').click();
  await expect(page.getByRole('heading', { name: 'Session done' })).toBeVisible();
  await expect(page.locator('.finish-stats')).toContainText('12/12');
  await app.check('session-done');
});

test('more is due than one session holds, and lines are practised before they are due', async ({ app }) => {
  test.setTimeout(240000);
  const { page, button } = app;
  await app.open();
  await app.knowOpening('scandinavian');
  await app.cards('due');
  const playThrough = async (end) => {
    for (;;) {
      await expect(page.locator('.line-ask').getByText('What do you play?').or(end).or(button('Next line')).first()).toBeVisible();
      if (await end.isVisible()) return;
      if (await button('Next line').isVisible()) { await button('Next line').click(); await expect(button('Next line')).toHaveCount(0); continue; } // a second tap must not skip a line
      await expect(button('Hint')).toBeEnabled();
      await app.move(await app.knownMove('scandinavian'));
      // Where two moves are right, the line may go on with the other one.
      await expect(page.locator('.line-ask .ok').or(page.locator('.line-ask', { hasText: 'is in your repertoire too' })).first()).toBeVisible();
      if (await page.locator('.line-ask .ok').count() === 0) throw new Error(await page.locator('.line-ask').textContent());
      await expect(page.locator('.line-ask .ok')).toHaveCount(0);
    }
  };
  const dueNow = async () => Number(/\d+/.exec(await page.locator('.btn.big').textContent())[0]);
  await app.tab('drill');
  const before = await dueNow();
  expect(before).toBeGreaterThan(18);
  await app.check('drill-much-due');
  await button(/^Review \d+ moves/, false).click();
  await playThrough(button('Finish'));
  await button('Finish').click();
  await expect(page.locator('.finish-rest')).toContainText(/^\d+ moves still due, in \d+ more lines?\.$/);
  await app.check('still-due');
  const left = Number(/\d+/.exec(await page.locator('.finish-rest').textContent())[0]);
  expect(before - left).toBeGreaterThanOrEqual(18); // every line of the session was asked
  await button('Keep reviewing').click();
  await app.asked(/What do you play\?$/);
  await app.tab('drill');
  expect(await dueNow()).toBe(left);
  await app.row('Practise').click();
  await app.check('practise-lines');
  await app.row('All your lines').click();
  await app.asked(/What do you play\?$/);
  await expect(page.locator('.play-title')).toHaveText('Review 1 of 5');
  await app.check('practise-question');
  // With nothing due, Review itself goes on with the lines that are not solid yet.
  await app.knowOpening('scandinavian');
  await app.tab('drill');
  await expect(button('Learn a new line')).toBeVisible();
  await expect(page.locator('.drill-top')).toContainText(/\d+ of 5\d\d lines learned\. \d+ to go in the /);
  await app.check('drill-nothing-due');
  // Without a line left in an opening you started (here: none is started), the plan gives the next one.
  await app.put('settings', [['openingPath', {}]]);
  await button('Learn a new line').click();
  await expect(page.locator('.line-kicker')).toContainText('New line');
  await app.tab('drill');
  await button(/^Review \d+ lines/, false).click();
  await expect(page.locator('.play-title')).toHaveText('Review 1 of 5');
  await app.tab('today');
  await page.locator('[data-step=reviews]').click();
  await expect(page.locator('.play-title')).toHaveText('Review 1 of 5');
});

test('the exam of an opening, its badge and the milestones', async ({ app }) => {
  test.setTimeout(150000);
  const { page, button } = app;
  const answer = async (move) => {
    await expect(page.locator('.line-ask')).toHaveText('Your move');
    await app.move(move || await app.knownMove('italian'));
    await expect(page.locator('.line-ask')).toHaveText(/^[✓✗]/);
  };
  await app.open();
  await app.row('Progress').click();
  await expect(page.getByRole('heading', { name: 'Pawn 1' })).toBeVisible();
  await app.check('progress-week-empty');
  await page.locator('[data-page=achievements]').click();
  await app.check('achievements-empty');
  await page.locator('[data-page=openings]').click();
  await expect(page.getByRole('heading', { name: 'Your first exam' })).toBeVisible();
  await expect(page.locator('.opening-badge')).toHaveCount(14);
  await app.check('progress-empty');
  await app.knowOpening('italian');
  await app.put('settings', [['bests', { run: 27, race: 31 }]]);
  await button('‹ Today').click();
  await expect(app.row('Progress')).toContainText(/\d+ new achievements/);
  await app.check('today-milestones');
  await app.row('Progress').click();
  await expect(page.locator('[data-milestone=run] .run')).toBeVisible();
  await app.check('progress-new');
  await page.locator('[data-page=openings]').click();
  await page.locator('[data-unit=italian]').click();
  await expect(button('Start exam')).toBeVisible();
  await app.check('exam-intro');
  await button('Start exam').click();
  await answer('h2h3');
  await app.check('exam-miss');
  const total = Number(/of (\d+)/.exec(await page.locator('.exam-tally').textContent())[1]);
  for (let i = 1; i < total; i++) { await answer(); if (i === 4) await app.check('exam-going'); }
  await expect(page.getByRole('heading', { name: 'Italian Game: Passed' })).toBeVisible();
  await app.check('exam-passed');
  await button('See the miss').click();
  await app.check('exam-look');
  await button('Done').click();
  await expect(page.getByRole('heading', { name: 'Next exam in 7 days' })).toBeVisible();
  await expect(page.locator('[data-unit=italian] .pips .on')).toHaveCount(1);
  await app.check('progress-passed');
  await page.locator('[data-page=achievements]').click();
  await expect(page.locator('[data-milestone=run] .run')).toHaveCount(0);
  // A week later, given up after two moves; an opening mastered and one close to its next exam.
  const ago = (days) => Date.now() - days * 864e5;
  await app.put('settings', [['exams', { italian: { passes: [ago(8)] }, kid: { passes: [ago(80), ago(60), ago(20)] }, ruy: { passes: [ago(60), ago(20)] } }]]);
  await button('‹ Today').click();
  await app.row('Progress').click(); // the exams passed made new achievements
  await expect(page.locator('[data-milestone=exams] .run')).toBeVisible();
  await button('‹ Today').click();
  await expect(app.row('Progress')).toContainText('Exam ready: Italian Game');
  await app.row('Progress').click();
  await page.locator('[data-page=openings]').click();
  await expect(button('Take the exam')).toBeVisible();
  await app.check('progress-ready');
  await button('Take the exam').click();
  await button('Start exam').click();
  await answer('h2h3');
  await answer('a2a3');
  await button('Stop').click();
  await expect(page.getByRole('heading', { name: 'Stopped early' })).toBeVisible();
  await app.check('exam-stopped');
  await button('See the 2 misses').click();
  await button('Next').click();
  await app.check('exam-look-2');
  await button('Done').click();
  await expect(page.locator('[data-unit=italian]')).toContainText('Exam tomorrow');
});

test('a race against the clock', async ({ app }) => {
  const { page, button } = app;
  await app.open();
  await app.tab('drill');
  await expect(page.locator('.mode').first()).toBeDisabled();
  await app.check('drill-locked');
  await app.tab('today');
  await button('Start').click();
  await button('Start').click();
  await app.asked();
  await app.learned(FIRST_LINE);
  await app.tab('drill');
  await page.locator('.mode').click();
  const mine = lineMoves(FIRST_LINE).filter((_, i) => i % 2 === 0);
  const play = async (m) => { await expect(page.locator('.line-ask')).toHaveText('Your move'); await app.move(m); await expect(page.locator('.line-ask .ok')).toBeVisible(); };
  await expect(page.locator('.line-ask')).toHaveText('Your move');
  await app.check('run-start');
  for (const m of mine) await play(m); // to the end of the line, and into the next
  await expect(page.locator('.line-ask')).toHaveText('Your move');
  await app.move('g1h1'); // the line goes on from near its end, where you have castled
  await expect(page.locator('.line-ask')).toContainText('−3 seconds');
  await app.check('race-miss');
  await button('Stop').click();
  await expect(page.locator('.big-score')).toHaveText(String(mine.length));
  await app.check('race-over');
  await button('Done').click();
  await expect(page.locator('.mode .best')).toContainText(String(mine.length));
  await app.check('drill-bests');
});

test('explanations stay when the next move is played, and wait while you read', async ({ app }) => {
  const { page, button } = app;
  const mine = lineMoves(FIRST_LINE).filter((_, i) => i % 2 === 0);
  const box = page.locator('.line-text');
  await app.open();
  await button('Start').click();
  await button('Start').click();
  for (const m of mine.slice(0, 3)) { await app.asked(/^(Play|Take|Castle)/); await app.move(m); await expect(button('Hint')).toBeDisabled(); }
  await expect(page.locator('.line-note')).toHaveCount(4);
  await expect(page.locator('.line-note').first()).toContainText('1.e4');
  await app.asked(/^(Play|Take|Castle)/);
  await app.move(mine[3]);
  // Scroll up at once: what the other side does then does not move the text.
  await box.evaluate((el) => { el.scrollTop = 0; });
  await expect(page.locator('.line-note')).toHaveCount(5);
  await expect(button('Newest ↓')).toBeVisible();
  expect(await box.evaluate((el) => el.scrollTop)).toBe(0);
  await app.check('reading-back');
  await button('Newest ↓').click();
  await expect(button('Newest ↓')).toHaveCount(0);
  await app.check('newest');
  // Looking back at a move and returning leaves the notes as they were.
  await button('Look back').click();
  await expect(page.locator('.line-note')).toHaveCount(0);
  await button('Forward').click();
  await expect(page.locator('.line-note')).toHaveCount(5);
});

// The longest texts of every kind of screen: the lines of one opening as you go through them.
test('the reasons in every line fit', async ({ app, phone }) => {
  test.skip(phone.width !== 393, 'The longest texts are checked on the iPhone.');
  test.setTimeout(240000);
  const { page, button } = app;
  await app.open();
  await app.tab('today');
  await app.row('My plan').click();
  await page.locator('.path-row', { hasText: 'King’s Indian' }).first().click();
  await page.locator('.opening-lines .path-row').first().click();
  await expect(page.locator('.line-kicker')).toBeVisible();
  await button('Start').click();
  await app.asked(/^(Play|Take|Castle)/);
  // Every pair of texts a lesson shows, put on the screen one after the other.
  const texts = await page.evaluate(async () => {
    const course = await (await fetch('data/course.json')).json();
    const out = [];
    for (const l of course.lines) l.keys.forEach((_, i) => {
      const white = !['italianblack', 'kid', 'london', 'ruy', 'scotch', 'blackopen', 'blackother'].includes(l.unit);
      const at = 2 * i + (white ? 0 : 1);
      const text = (n) => (n >= 0 && l.notes[n] >= 0 ? course.notes[l.notes[n]][0] : '');
      out.push([text(at - 1), text(at), `${l.name}, move ${i + 1}`]);
    });
    return out.sort((a, b) => (b[0] + b[1]).length - (a[0] + a[1]).length).slice(0, 40);
  });
  const cut = await page.evaluate(async ([list, themes]) => {
    const [theirs, yours] = document.querySelectorAll('.line-note:last-child p');
    const note = theirs.parentElement;
    const box = document.querySelector('.line-text');
    document.querySelector('.line-ask b').textContent = 'Take the knight on d5 with the bishop from c4, check.';
    const cut = [];
    for (const id of themes) {
      document.documentElement.dataset.theme = id;
      document.body.getBoundingClientRect(); // asks for the theme's fonts, which `ready` then waits for
      await new Promise(requestAnimationFrame);
      await document.fonts.ready;
      window.dispatchEvent(new Event('resize'));
      await new Promise((done) => { setTimeout(done, 300); });
      cut.push(...list.filter(([a, b]) => { theirs.innerHTML = `<b>10...Nxd4</b> ${a}`; yours.textContent = b; note.classList.remove('tight'); if (note.offsetHeight > box.clientHeight) note.classList.add('tight'); return note.offsetHeight > box.clientHeight + 1; }).map(([a, b, name]) => `${id}, ${name}: ${(a + b).length}`));
    }
    return cut;
  }, [texts, THEME_IDS]);
  expect(cut).toEqual([]);
});

test('trouble spots and the drill page', async ({ app }) => {
  const { page, button } = app;
  await app.open();
  await app.missed(2);
  await app.tab('drill');
  await expect(app.row('Practise')).toBeVisible();
  await app.check('drill-page');
  await app.row('Practise').click();
  await app.check('practise-few');
  await app.row('Trouble spots').click();
  await expect(button('Show answer')).toBeVisible();
  await app.check('question');
  await button('Show answer').click();
  await app.check('answer');
  await app.move(await app.arrow());
  await expect(page.locator('.drill-info .ok')).toBeVisible();
  await app.check('after');
  await button('Next').click();
  await expect(button('Show answer')).toBeVisible();
  await button('Show answer').click();
  const move = await app.arrow();
  await app.move(move);
  await button('Next').click();
  for (let i = 0; i < 2; i++) {
    await expect(button('Show answer')).toBeEnabled();
    await button('Show answer').click();
    await app.move(await app.arrow());
    await button('Next').click();
  }
  // Lines of several openings and of both colours: each can be practised on its own.
  await app.knowOpening('scandinavian');
  await app.knowOpening('kid');
  await app.tab('drill');
  await app.row('Practise').click();
  await app.check('practise-many');
  await app.row('Your lines as Black').click();
  await app.asked(/What do you play\?$/);
  await app.tab('drill');
  await app.row('Practise').click();
  await app.row('Against the Scandinavian').click();
  await app.asked(/What do you play\?$/);
});

test('practice games, short and long', async ({ app }) => {
  await app.open();
  await app.tab('drill');
  await app.row('Play the computer').click();
  await app.check('play-the-computer');
  await app.row('Practice game').click();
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
    await app.row('Finish your game').click();
    await expect(app.page.locator('.practice-moves .pair').last()).toBeVisible();
    await app.check(`game-${n}`);
    // The same game with the longest thing the coach says.
    await app.page.locator('.practice-coach .comment').evaluate((el) => {
      el.innerHTML = '<p><b class="bad">Wait. </b>Nxe5 is not in your lines. Your opening plays Bxf7+ or O-O here.</p><p>Nxe5 loses a knight for a pawn, and the position goes from a little better to clearly worse. The engine’s best reply: Nxe5 Bxf7+ Kxf7 Qh5+ g6 Qxe5.</p>';
    });
    await app.check(`game-${n}-coach`);
  }
  await app.button('Resign').click();
  await expect(app.button('Review game')).toBeVisible();
  await app.check('finished');
});

test('a ladder game: pieces taken, looking back and the analysis board', async ({ app }) => {
  const { page, button } = app;
  const game = (sans, extra = {}) => app.put('settings', [['practiceGame', { ladder: 800, next: 800, side: 'white', sans, blind: false, peeks: 0, ...extra }]]);
  const piece = (sq, role) => expect.poll(() => page.evaluate(([at, kind]) => [...document.querySelectorAll('cg-board piece')].some((p) => p.cgKey === at && p.className.includes(kind)), [sq, role])).toBe(true);
  const saved = () => page.evaluate(() => new Promise((resolve) => { const req = indexedDB.open('chess-study'); req.onsuccess = () => { req.result.transaction('settings').objectStore('settings').get('practiceGame').onsuccess = (e) => { req.result.close(); resolve(e.target.result.sans); }; }; }));
  const resume = async () => { await app.tab('today'); await app.row('Finish your game').click(); await expect(page.locator('.practice-moves .pair').last()).toBeVisible(); };
  const sans = ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5'];
  const text = page.locator('.practice-aside');
  await app.open();
  await game(sans);
  await resume();
  await expect(page.locator('.taken-side').first()).toHaveAttribute('aria-label', 'You took: pawn');
  await app.check('live');

  // Looking back: the arrows and the moves themselves, and the board can't be changed there.
  await button('Previous move').click();
  await piece('d5', 'black queen');
  await expect(text).toContainText('After 3. Nc3.');
  await app.check('looking-back');
  await page.locator('.practice-moves .mv', { hasText: 'exd5' }).click();
  await expect(text).toContainText('After 2. exd5.');
  await app.move('d2d4');
  await piece('d2', 'white pawn');
  await button('Back to game').click();
  await piece('a5', 'black queen');

  // Trying moves for both sides leaves the game alone.
  await button('Analyze').click();
  await app.check('analysis');
  await app.move('b2b4');
  await app.move('a5b4');
  await piece('b4', 'black queen');
  await expect(page.locator('.practice-moves .mv.try')).toHaveText(['b4', 'Qxb4']);
  await expect(page.locator('.taken-side').last()).toHaveAttribute('aria-label', '800 took: pawn, pawn, ahead by 1');
  await app.check('analysis-moves');
  await button('Previous move').click();
  await piece('a5', 'black queen');
  await button('Start over').click();
  await expect(page.locator('.practice-moves .mv.try')).toHaveCount(0);
  await piece('b2', 'white pawn');
  await app.move('d2d4');
  await page.locator('[data-back]').click(); // one step: out of the analysis, not out of the game
  await piece('d2', 'white pawn');
  expect(await saved()).toEqual(sans);

  // The opponent moves while you analyze: the board stays yours, and the game has gone on.
  await app.move('g1f3');
  await button('Analyze').click();
  await expect(text).toContainText('Black has played', { timeout: 30000 });
  await app.check('analysis-news');
  await button('Back to game').click();
  await expect(page.locator('.practice-coach')).toContainText('Your move');
  await expect.poll(async () => (await saved()).length).toBe(8);

  // A long game with much taken, looked through from its start.
  await game(SANS.slice(0, SANS.length - (SANS.length % 2)));
  await resume();
  await app.check('long');
  await button('Analyze').click();
  await app.check('long-analysis');
  await button('Back to game').click();
  await page.locator('.practice-moves .mv').first().evaluate((el) => el.click());
  await expect(page.locator('.practice-moves .mv.cur')).toBeInViewport();
  await app.check('long-start');
  await button('Previous move').click();
  await expect(text).toContainText('The start of the game.');
  await expect(button('Previous move')).toBeDisabled();
  await button('Back to game').click();
  await button('Resign').click();
  await expect(button('Review')).toBeVisible();
  await button('Previous move').click();
  await expect(button('Review game')).toBeEnabled();
  await app.check('over-looking-back');

  // Blindfold there is nothing to look at, so neither is offered.
  await game(sans, { blind: true });
  await resume();
  await expect(button('Peek')).toBeVisible();
  await expect(button('Analyze')).toHaveCount(0);
  await expect(button('Previous move')).toHaveCount(0);
  await expect(page.locator('.taken')).toBeHidden();
});

// Some months of work: a rank, goals, a table of weeks and most kinds of rewards.
const HISTORY = [
  ['reviewLog', Object.fromEntries(Array.from({ length: 60 }, (_, i) => [day(Date.now() - i * 864e5), 20 + (i % 9) * 4]))],
  ['planLog', Object.fromEntries(Array.from({ length: 60 }, (_, i) => [day(Date.now() - i * 864e5), { puzzles: 9 + (i % 5), lines: 1, vision: 1, ladder: 1, won: i % 2 }]))],
  ['ladder', Object.fromEntries(Array.from({ length: 11 }, (_, i) => [500 + 100 * i, { won: 1, drawn: 0, lost: i % 3, first: Date.now() - (20 - i) * 864e5 }]))],
  ['exams', { kid: { passes: [1, 2, 3] } }],
];

test('ranks, goals, your weeks and things to unlock', async ({ app }) => {
  const { page } = app;
  await app.open();
  await app.put('settings', HISTORY);
  await app.tab('drill');
  await app.tab('today');
  await expect(app.row('Progress')).toContainText(/\d+ new achievements/);
  await app.row('Progress').click();
  await expect(page.locator('[data-milestone=solved]')).toContainText('1,000 puzzles');
  await app.check('achievements');
  await page.locator('[data-page=now]').click();
  await expect(page.locator('.week-table li.now')).toBeVisible();
  await app.check('week');
  await page.locator('[data-page=rewards]').click();
  await expect(page.locator('[data-unlock=marble]')).toBeEnabled();
  await expect(page.locator('[data-unlock=gold]')).toBeDisabled();
  await page.locator('[data-unlock=marble]').click();
  await page.locator('[data-unlock=rounded]').click();
  await app.check('rewards');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-board', 'marble');
  await app.tab('today'); // the app opens where it was
  await expect(page.locator('.today-card')).toBeVisible();
  await app.check('today-own-board');
});

test('the ladder: a win makes the next opponent stronger', async ({ app }) => {
  const { page, button } = app;
  await app.open();
  await app.row('Play a slow game').click();
  await expect(page.getByRole('heading', { name: 'Next opponent: 500' })).toBeVisible();
  await expect(page.locator('.rung:not(:disabled)')).toHaveCount(1);
  await app.check('ladder-new');
  await button('Play as White').click();
  await expect(page.locator('.practice-coach')).toContainText('against 500');
  await app.check('ladder-first-move');
  await app.move('e2e4');
  await expect(page.locator('.practice-moves')).toContainText(/1\. e4 \S+/, { timeout: 30000 });
  await expect(button('Hint')).toHaveCount(0);
  await app.check('ladder-game');
  // Carried on one move before the end, against an opponent who has walked into mate.
  await app.put('settings', [['practiceGame', { ladder: 500, next: 500, side: 'white', sans: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6'], blind: false, peeks: 0 }]]);
  await app.tab('today');
  await expect(app.row('Finish your game')).toContainText('Against the computer, 500');
  await app.row('Finish your game').click();
  await expect(page.locator('.practice-coach')).toContainText('Your move');
  await app.move('h5f7');
  await expect(page.locator('.practice-coach')).toContainText('You beat 500. The next opponent is 600.');
  await expect(button('Play 600')).toBeVisible();
  await expect(page.locator('.confetti')).toHaveCount(0); // none with reduced motion
  await app.check('ladder-won');
  await button('Ladder').click();
  await expect(page.locator('.rung.won')).toHaveCount(1);
  await app.check('ladder');
  await button('Play as Black').click();
  await expect(page.locator('.practice-moves')).toContainText(/1\. \S+/, { timeout: 30000 });
  await app.move((await page.locator('.practice-moves').textContent()).includes('e4') ? 'e7e5' : 'd7d5');
  await button('Resign').click();
  await expect(page.locator('.practice-coach')).toContainText('600 stays your opponent');
  await app.check('ladder-lost');
  await app.tab('today');
  await app.row('Progress').click();
  await expect(page.locator('[data-milestone=beaten] .run')).toBeVisible();
  await expect(page.locator('[data-milestone=quick]')).toContainText('1 of 1');
});

test('mistakes from my games', async ({ app }) => {
  await app.open();
  await app.put('games', [[null, reviewedGame('g')]]);
  await app.tab('today');
  await app.row('Practise your mistakes').click();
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
  await expect(app.button('See a sample review')).toBeVisible();
  await app.check('no-games');
  await app.button('See a sample review').click();
  await expect(app.page.locator('.coach-card')).toContainText('key moments');
  await app.check('sample-review');
  await app.button('Next key moment').click();
  await expect(app.page.locator('.coach-head')).toBeVisible();
  await app.check('sample-moment');
  await app.page.locator('[data-back]').click();
  await expect(app.button('See a sample review')).toBeVisible();
  await app.put('games', [[null, reviewedGame('g')], [null, reviewedGame('h', { analysis: null, deviation: null })]]);
  await app.tab('games');
  await expect(app.page.locator('.row').first()).toBeVisible();
  await app.check('games');
  await app.put('settings', [['chesscomUser', 'EastonTheKnightRider'], ['lichessUser', 'averyveryverylongusername'], ['lastSync', Date.now()]]);
  await app.tab('games');
  await expect(app.button('Change')).toBeVisible();
  await expect(app.page.locator('.list .row').first()).toBeVisible();
  await app.check('games-synced');
  await app.button('Change').click();
  await app.check('games-names');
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
  await app.button('As Black').click();
  await expect(app.page.locator('.map-row', { hasText: 'Evans Gambit' })).toHaveCount(0);
  await expect(app.page.locator('.map-row', { hasText: 'Ruy Lopez' })).toBeVisible();
  await app.check('map-black');
  await app.button('All').click();
  await app.button('More actions').click();
  await app.check('map-menu', { end: false });
  await app.page.keyboard.press('Escape');
  await app.page.locator('.map-row', { hasText: 'Italian' }).first().click();
  await expect(app.button('‹ Map')).toBeVisible();
  await app.check('section');
  await app.page.locator('.card.compact .row').first().click();
  await expect(app.page.locator('cg-board')).toBeVisible();
  for (const panel of ['Moves', 'Branches', 'Book', 'Edit']) {
    if (await app.page.getByRole('tab', { name: panel }).isVisible()) await app.page.getByRole('tab', { name: panel }).click();
    await app.check(`chapter-${panel}`);
  }
  for (let i = 0; i < 6; i++) await app.button('Forward').click();
  await app.check('chapter-move');
  await app.tab('study');
  await app.page.locator('.chip', { hasText: /^Map$/ }).click();
  await app.button('Free board').click();
  await expect(app.page.locator('cg-board')).toBeVisible();
  await app.check('free-board');
  // Along the branches: many of them, transpositions, long names, and off the map.
  const branch = async (move) => { await app.branch(move); await expect(app.page.locator('.br-row').first()).toBeVisible(); };
  await expect(app.page.locator('.br-yours').first()).toBeVisible();
  await app.check('branches-start');
  await app.branch('', app.button(/more moves/, false));
  await app.check('branches-all');
  for (const move of ['1.c4', '1…Nf6', '2.Nc3', '2…g6']) { await branch(move); await app.check(`branches-${move.replace('…', 'b')}`); }
  await expect(app.page.locator('.br-row.joins')).toContainText('King\'s Indian');
  await app.branch('', app.page.locator('.br-cross').first());
  await expect(app.page.locator('.br-sep.joins')).toBeVisible();
  await app.check('branches-transposed');
  await app.page.locator('.br-step').first().click();
  await expect(app.page.locator('.br-step')).toHaveCount(1);
  for (let i = 0; i < 3; i++) { await app.page.locator('.br-then').first().click(); await app.check(`branches-further-${i}`); }
  await app.button('Start').click();
  await app.move('h2h4'); await app.move('a7a6'); await app.move('h4h5'); await app.move('a6a5'); await app.move('h5h6');
  await expect(app.page.getByText('No opening goes through this position')).toBeVisible();
  await app.check('branches-off-the-map');
  // A pawn that reaches the end: the four pieces, as the theme draws them.
  for (const m of ['a5a4', 'h6g7', 'b7b6', 'g7h8']) await app.move(m);
  await expect(app.page.locator('.promo-btn')).toHaveCount(4);
  await app.check('promotion');
  await app.button('Queen').click();
  await expect(app.page.locator('.promo-btn')).toHaveCount(0);
  await app.button('Save to chapter…').click();
  await app.check('save-to-chapter');
  await app.button('More actions').click();
  await app.page.getByRole('menuitem', { name: 'Paste FEN or PGN…' }).click();
  await app.check('paste');
  await app.button('More actions').click();
  await app.page.getByRole('menuitem', { name: 'Set up a position…' }).click();
  await app.check('set-up-position');
});

test('your lines as text', async ({ app }) => {
  const { page, button } = app;
  const row = (text) => page.locator('.ln-row', { hasText: text }).first();
  const opening = async (name) => { await app.tab('study'); await page.locator('.map-row', { hasText: name }).first().click(); await expect(page.locator('.ln-row').first()).toBeVisible(); };
  await app.open();
  await app.learned('Fried Liver: the king steps back, 7...Ke8');
  await opening('Italian');
  await app.check('lines');
  await row('Giuoco Piano').click();
  await expect(row('Giuoco Piano')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.ln-about')).toHaveCount(1);
  await app.check('lines-open');
  await row('Giuoco Piano').click();
  await expect(page.locator('.ln-about')).toHaveCount(0);
  await button('Open all').first().click();
  await app.check('lines-all');
  await row('the king steps back, 7...Ke8').click();
  await app.check('lines-line');
  await button('Review line').click();
  await button('‹ Back').click();
  await expect(page.locator('.ln-row.here')).toContainText('the king steps back, 7...Ke8');
  await page.locator('.ln-about').getByRole('button', { name: 'Explore' }).click();
  await expect(page.locator('cg-board')).toBeVisible();
  await button('‹ Back').click();
  await expect(page.locator('.ln-row.here')).toBeInViewport();
  await opening('Indian Def');
  await button('Open all').first().click();
  await app.check('lines-black');
});

test('the guides, move by move', async ({ app }) => {
  await app.open();
  await app.tab('study');
  await app.button('Guides').click();
  await expect(app.page.locator('.guide-card').first()).toBeVisible();
  await app.check('guides');
  await expect(app.page.locator('.side-head')).toHaveText([/^You play White/, /^You play Black/]);
  await app.page.getByRole('radio', { name: 'Black' }).click();
  await expect(app.page.locator('.guide-card .side-tag').first()).toHaveText('You play Black');
  await expect(app.page.locator('.guide-card .side-tag.white')).toHaveCount(0);
  await app.check('guides-black');
  await app.page.getByRole('radio', { name: 'Both sides' }).click();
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

test('a wrong try in a puzzle', async ({ app }) => {
  const { page, button } = app;
  // One puzzle, as if from the opening with the longest name: a good move that misses a mate in one.
  const data = JSON.parse(readFileSync(new URL('../public/data/puzzles.json', import.meta.url), 'utf8'));
  const row = data.puzzles.find((p) => p[0] === 'ndpON');
  row[5] = data.units.indexOf('italianblack');
  await page.route('**/data/puzzles.json', (r) => r.fulfill({ json: { ...data, puzzles: [row] } }));
  await app.open();
  await page.locator('.day-step', { hasText: 'Puzzles' }).click();
  await expect(button('Hint')).toBeEnabled();
  await app.move('e4f2');
  const why = page.locator('.drill-feedback p').nth(1);
  await expect(why).toContainText('there is a checkmate in one move here', { timeout: 30000 });
  await app.check('wrong');
  // The longest it gets.
  await why.evaluate((el) => { el.textContent = 'After Qxc3+, White answers Qxf7+, which attacks the king, queen and rook at once, and you lose the queen, a knight and a bishop for a rook. There is a forced checkmate in 3 moves here. Look for moves that leave White almost no choice.'; });
  await app.check('wrong-long');
  await app.move('f6f2');
  await expect(page.getByText('From a Lichess game that began with the Italian Game or an early queen attack. You play Black.')).toBeVisible();
  await app.check('solved');
});

test('puzzles', async ({ app }) => {
  test.setTimeout(150000);
  const { page, button } = app;
  await app.open();
  await app.put('settings', [['planSize', 'short']]);
  await page.locator('.day-step', { hasText: 'Puzzles' }).click();
  await expect(page.locator('cg-board')).toBeVisible();
  await app.check('puzzle-start');
  for (let i = 0; i < 5; i++) {
    await expect(page.locator('.play-title')).toHaveText(`Puzzle ${i + 1} of 5`);
    for (;;) {
      await expect(button('Hint').or(button(/^(Next puzzle|Finish)$/))).toBeEnabled();
      if (!await button('Hint').count()) break;
      if (!i) await app.check('puzzle');
      await button('Hint').click();
      if (!i) await app.check('puzzle-hint');
      await button('Show the move').click();
      await app.move(await app.arrow());
      await page.waitForTimeout(700);
    }
    await app.check(`puzzle-${i}-solved`);
    await button(/^(Next puzzle|Finish)$/).click();
  }
  await expect(page.getByRole('heading', { name: 'Set done' })).toBeVisible();
  await app.check('puzzles-done');
  await expect(button(/^Next: /)).toBeVisible();
  await app.tab('today');
  await expect(page.locator('.day-step.done', { hasText: 'Puzzles' })).toBeVisible();
  await app.tab('drill');
  await app.row('Puzzles').click();
  await expect(page.getByRole('heading', { name: 'By idea' })).toBeVisible();
  await app.check('puzzle-list');
});

test('visualization: every exercise, and a daily set to its end', async ({ app }) => {
  test.setTimeout(200000);
  const { page, button } = app;
  const ask = page.locator('.vision-ask');
  const big = page.locator('.vision-big');
  const tap = (sq) => app.tapSquare(sq);
  // One of them wrong.
  const colours = async () => {
    await app.check('colours-start');
    await button('Start').click();
    for (let i = 0; i < 10; i++) {
      await expect(page.locator('.vision-dots i').nth(i)).toHaveClass('now'); // the next question is there
      const light = isLight(await big.textContent());
      if (i === 2) {
        await button(light ? 'Dark' : 'Light').click();
        await expect(page.locator('.vision-said.bad')).toHaveText(light ? 'Light' : 'Dark');
        await expect(page.locator('.btn.is-right')).toHaveText(light ? 'Light' : 'Dark');
        await app.check('colours-wrong');
      } else {
        await button(light ? 'Light' : 'Dark').click();
        await expect(page.locator('.vision-dots .right')).toHaveCount(i < 2 ? i + 1 : i);
        if (i === 6) await app.check('colours-right');
      }
    }
    await expect(big).toHaveText('9 of 10');
    await app.check('colours-over');
  };
  // Every answer worked out from what was on the screen.
  const follow = async (n) => {
    if (!n) await app.check('follow-start');
    await button('First move').click();
    const sans = [];
    for (;;) {
      sans.push(await big.textContent());
      if (!n && sans.length === 2) await app.check('follow-move');
      if (await button('I have it').count()) break;
      await button('Next move').click();
    }
    await button('I have it').click();
    const { pieces, chess } = trackPieces(sans);
    const name = (p) => (p ? `${p.color === 'w' ? 'White' : 'Black'} ${{ p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }[p.type]}` : 'Nothing');
    for (let q = 0; q < 2; q++) {
      const text = await ask.textContent();
      if (!n) await app.check(`follow-question-${q}`);
      const sq = /([a-h][1-8])\?$/.exec(text)?.[1];
      await expect(page.locator('.vision-seat')).toHaveText(/ (White|Black) at the bottom/);
      if (text.startsWith('Where')) {
        const { square } = pieces.find((p) => (/ from /.test(text) ? p.from === sq : text.includes(name(p).toLowerCase())));
        await tap(turned(square)); // the board seen from the other side: no mistake
        await expect(page.locator('.line-text')).toContainText('Tap once more');
        await app.check(`follow-turned-${q}`);
        await tap(square);
      }
      else if (text.startsWith('What')) await button(name(chess.get(sq))).click();
      else await button(chess.moves({ verbose: true }).some((m) => m.captured && m.to === sq) ? 'Yes' : 'No').click();
      await expect(page.locator('.line-text .ok')).toBeVisible();
      if (!n) await app.check(`follow-answer-${q}`);
      await expect(ask).not.toHaveText(text); // a right answer goes on by itself
    }
    await expect(ask).toHaveText('You saw it all');
    await app.check(`follow-over-${n}`);
  };
  // All of it wrong but the last piece.
  const memory = async () => {
    await app.check('memory-start');
    await button('Show it').click();
    await expect(page.locator('cg-board piece')).toHaveCount(3);
    await app.check('memory-look');
    await button('I have it').click();
    for (let i = 0; i < 3; i++) {
      await expect(page.locator('cg-board piece')).toHaveCount(i);
      if (i === 1) await app.check('memory-place');
      await tap(i ? 'e5' : 'e4');
      await expect(page.locator('cg-board piece')).toHaveCount(i + 1);
    }
    await expect(ask).toHaveText(/ of 3$/);
    await app.check('memory-over');
  };
  // A wrong step first, then found by trying knight moves in order.
  const routes = async () => {
    await expect(ask).toHaveText(/^Knight/);
    const [from, to] = (await ask.textContent()).match(/[a-h][1-8]/g);
    await app.check('route-start');
    await tap(from);
    await expect(page.locator('.line-text .bad')).toContainText('does not reach');
    await app.check('route-wrong');
    const hops = (sq) => { const x = sq.charCodeAt(0); const y = +sq[1]; return [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]].map(([a, b]) => String.fromCharCode(x + a) + (y + b)).filter((s) => /^[a-h][1-8]$/.test(s)); };
    await tap(hops(from).find((s) => hops(s).includes(to)));
    await tap(to);
    await expect(page.locator('.cg-shapes line')).toHaveCount(2);
    await app.check('route-over');
  };
  await app.open();
  await app.tab('drill');
  await app.row('Visualization').click();
  await expect(page.getByRole('heading', { name: 'The way there' })).toBeVisible();
  await app.check('vision-home');
  for (const [name, play] of [['Light or dark?', colours], ['Piece routes', routes]]) {
    await page.locator('.path-row', { hasText: name }).click();
    await expect(ask).toBeVisible();
    await play();
    await button('‹ Back').click();
    await expect(page.getByRole('heading', { name: 'The way there' })).toBeVisible();
  }
  await app.put('settings', [['planSize', 'short']]);
  await app.tab('today');
  await page.locator('.day-step', { hasText: 'Vision' }).click();
  await expect(page.locator('.play-title')).toHaveText('1 of 3');
  // The warm-up depends on the day.
  const first = await ask.textContent();
  await (first === 'Light or dark?' ? colours : routes)();
  await button('Next').click();
  await follow(0);
  await button('Next').click();
  await memory();
  await button('Finish').click();
  await expect(page.getByRole('heading', { name: 'Set done' })).toBeVisible();
  await app.check('vision-done');
  await button('Done').click();
  await expect(page.locator('.day-step.done', { hasText: 'Vision' })).toBeVisible();
});

test('visualization at the higher levels, and a blindfold game', async ({ app }) => {
  test.setTimeout(150000);
  const { page, button } = app;
  const ask = page.locator('.vision-ask');
  await app.open();
  const level = (n) => ({ level: n, run: 0, misses: 0 });
  await app.put('settings', [['visionState', { at: 1, levels: { colours: level(2), follow: level(10), memory: level(26), routes: level(6) }, colourMs: 1400, blind: { games: 3, peeks: 4 } }]]);
  await app.tab('drill');
  await app.row('Visualization').click();
  await expect(page.getByRole('heading', { name: 'The way there' })).toBeVisible();
  await app.check('vision-home-far');
  const open = async (name) => { await page.locator('.path-row', { hasText: name }).click(); await expect(ask).toBeVisible(); };
  const back = async () => { await button('‹ Back').click(); await expect(page.getByRole('heading', { name: 'The way there' })).toBeVisible(); };
  await open('Light or dark?');
  await button('Start').click();
  await expect(page.locator('.vision-big')).toHaveText(/^[a-h][1-8]$/);
  await button(isLight(await page.locator('.vision-big').textContent()) ? 'Light' : 'Dark').click();
  await expect(page.locator('.vision-big')).toHaveText(/–/);
  await app.check('diagonal');
  const [a, b] = (await page.locator('.vision-big').textContent()).split(' – ');
  await button(onDiagonal(a, b) ? 'Yes' : 'No').click();
  await expect(page.locator('.vision-dots .right')).toHaveCount(2);
  await app.check('diagonal-right');
  await back();
  await open('Follow the moves');
  await button('First move').click();
  await button('Next move').click();
  await button('From the start').click();
  await button('First move').click();
  while (!await button('I have it').count()) await button('Next move').click();
  await button('I have it').click();
  for (let q = 0; q < 2; q++) {
    await app.check(`far-question-${q}`);
    if (/^Where/.test(await ask.textContent())) { await app.tapSquare('a5'); if (/Tap once more/.test(await page.locator('.line-text').textContent())) await app.tapSquare('a5'); } else await page.locator('.play-controls .btn').first().click();
    await app.check(`far-answer-${q}`);
    // A lucky guess goes on by itself.
    if (await page.locator('.line-text .bad').count()) await button('Go on').click();
    else await page.waitForTimeout(1300);
  }
  await app.check('far-over');
  await back();
  await open('Remember the position');
  await button('Show it').click();
  await app.check('far-memory');
  await button('I have it').click();
  await app.check('far-memory-place');
  await back();
  await open('Piece routes');
  await app.check('far-route');
  await back();

  await button('Play blindfold').click();
  await expect(page.getByLabel('Blindfold: hide the pieces')).toBeChecked();
  await app.check('blind-setup');
  await page.locator('select').first().selectOption('italian');
  await page.locator('.btn.big').click();
  await expect(page.locator('cg-board piece').first()).toHaveCSS('opacity', '0');
  await app.check('blind-start');
  await app.tapSquare('e4');
  await expect(page.locator('.practice-coach')).toContainText('None of your pieces is on e4');
  await app.move('e2e5');
  await expect(page.locator('.practice-coach')).toContainText('e2 to e5 is not a legal move');
  await app.move('e2e4');
  await expect(page.locator('.practice-coach')).toContainText('Your move', { timeout: 30000 });
  await expect(page.locator('cg-board square.last-move')).toHaveCount(0);
  await app.check('blind-move');
  await button('Peek').click();
  await expect(page.locator('cg-board piece').first()).toHaveCSS('opacity', '1');
  await expect(page.locator('cg-board piece').first()).toHaveCSS('opacity', '0', { timeout: 5000 });
  await button('Resign').click();
  await expect(page.locator('cg-board piece').first()).toHaveCSS('opacity', '1');
  await expect(page.locator('.practice-coach')).toContainText('Blindfold, with 1 peek');
  await app.check('blind-over');
});
