import { test, expect } from '@playwright/test';

test.beforeEach(({ page }) => { page.on('pageerror', (e) => { throw e; }); });

const today = (page) => page.locator('.today-card');
const tab = (page, id) => page.locator(`#tabs [data-tab=${id}]`).click();

async function open(page) {
  await page.goto('./');
  await expect(today(page)).toBeVisible();
}

// Plays a move on the board, seen from White's side.
async function move(page, from, to) {
  // The board element is replaced while the screen is being built.
  let box = null;
  await expect.poll(async () => { box = await page.locator('cg-board').boundingBox(); return box; }).not.toBeNull();
  const size = box.width / 8;
  for (const sq of [from, to]) {
    await page.mouse.click(box.x + (sq.charCodeAt(0) - 97 + 0.5) * size, box.y + (8 - Number(sq[1]) + 0.5) * size);
  }
}

const readAll = (page, store) => page.evaluate((name) => new Promise((resolve) => {
  const open = indexedDB.open('chess-study');
  open.onsuccess = () => {
    const get = open.result.transaction(name).objectStore(name).getAll();
    get.onsuccess = () => { open.result.close(); resolve(get.result); };
  };
}), store);
const learned = async (page) => (await readAll(page, 'srs')).filter((c) => c.seen).length;

async function startDrill(page) {
  await today(page).getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('.line-kicker')).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('.line-ask')).toHaveText('Play the pawn to e4.');
}

test('the page refuses foreign code and unknown addresses, and still runs the engine', async ({ page }) => {
  await open(page);
  const seen = await page.evaluate(async () => {
    const blocked = [];
    document.addEventListener('securitypolicyviolation', (e) => blocked.push(e.effectiveDirective));
    const img = document.createElement('div');
    img.innerHTML = '<img src="x" onerror="window.foreign = true">';
    document.body.append(img);
    await fetch('https://example.com/').catch(() => {});
    const engine = await new Promise((resolve, reject) => {
      const w = new Worker('engine/stockfish-19-lite-single.js');
      w.onmessage = (e) => { if (e.data === 'uciok') resolve('ready'); };
      w.onerror = (e) => reject(new Error(e.message));
      w.postMessage('uci');
    });
    return { blocked, engine, foreign: window.foreign };
  });
  expect(seen.engine).toBe('ready');
  expect(seen.foreign).toBeUndefined();
  expect(seen.blocked).toContain('connect-src');
  expect(seen.blocked.some((d) => d.startsWith('script-src'))).toBe(true);
});

test.describe('the Back button', () => {
  test('goes up one screen at a time, and leaves the app only from Today', async ({ page }) => {
    await page.goto('about:blank');
    await open(page);
    await tab(page, 'study');
    await page.locator('.map-row').first().click();
    await expect(page.getByRole('button', { name: '‹ Map' })).toBeVisible();
    await page.locator('.card.compact .row').first().click();
    await expect(page.getByRole('button', { name: '‹ Back' })).toBeVisible();

    await page.goBack();
    await expect(page.getByRole('button', { name: '‹ Map' })).toBeVisible();
    await page.goBack();
    await expect(page.locator('.map-row').first()).toBeVisible();
    await page.goBack();
    await expect(today(page)).toBeVisible();
    await expect.poll(() => page.evaluate(() => history.state.at)).toBe(0);
    await page.goBack();
    expect(page.url()).toBe('about:blank');
  });

  test('uses up nothing extra after moving between tabs and the buttons on screen', async ({ page }) => {
    await page.goto('about:blank');
    await open(page);
    for (const id of ['games', 'library', 'drill']) await tab(page, id);
    await page.goBack();
    await expect(today(page)).toBeVisible();
    await page.getByRole('button', { name: 'My plan' }).click();
    await page.getByRole('button', { name: '‹ Today' }).click();
    await expect(today(page)).toBeVisible();
    await expect.poll(() => page.evaluate(() => history.state.at)).toBe(0);
    await page.goBack();
    expect(page.url()).toBe('about:blank');
  });

  test('returns from a drill to Today', async ({ page }) => {
    await open(page);
    await startDrill(page);
    await page.goBack();
    await expect(today(page)).toBeVisible();
  });
});

test('an opening that loads late does not cover the page you went on to', async ({ page }) => {
  await open(page);
  await tab(page, 'study');
  await expect(page.locator('.map-row').first()).toBeVisible();
  await page.evaluate(() => { document.querySelector('.map-row').click(); document.querySelector('#tabs [data-tab=study]').click(); });
  await page.waitForTimeout(1500);
  await expect(page.locator('.map-row').first()).toBeVisible();
});

test('Back asks before it drops unsaved moves', async ({ page }) => {
  let asked = 0;
  page.on('dialog', (d) => { asked++; d.dismiss(); });
  await open(page);
  await tab(page, 'study');
  await page.locator('.map-row').first().click();
  await page.locator('.card.compact .row').first().click();
  await expect(page.locator('cg-board')).toBeVisible();
  await move(page, 'a2', 'a3');
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeVisible();
  for (const times of [1, 2]) {
    await page.goBack();
    await expect.poll(() => asked).toBe(times);
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeVisible();
  }
});

test('a practice game explains a move that is not in the opening', async ({ page }) => {
  await open(page);
  await page.locator('.also-row', { hasText: 'Play a slow game' }).click();
  await page.locator('.also-row', { hasText: 'Practice game' }).click();
  await page.locator('select').first().selectOption('italian');
  await page.locator('.btn.big').click();
  await expect(page.locator('cg-board')).toBeVisible();
  await move(page, 'g2', 'g4');
  const coach = page.locator('.practice-coach');
  await expect(coach).toContainText('g4 is not in your lines');
  await expect(coach).toContainText(/best reply|good reply|less accurate|playable/, { timeout: 30000 }); // the engine's reason
});

test.describe('all openings', () => {
  const show = async (page) => {
    await open(page);
    await tab(page, 'study');
    await page.getByRole('button', { name: 'All openings', exact: true }).click();
    await page.getByRole('button', { name: 'Every opening' }).click();
    await page.getByRole('button', { name: /^Evans Gambit/ }).click();
    await expect(page.locator('.bk-table')).toBeVisible();
  };

  test('shows the move you tap, who is better and the idea, with the board and table on one phone screen', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 760 });
    await show(page);
    const move = page.locator('.bk-table [data-at="1-10"]');
    await move.click();
    await expect(move).toHaveClass(/on/);
    await expect(page.locator('.bk-now')).toContainText('5…Be7');
    await expect(page.locator('.bk-verdict')).toContainText(/better|equal|winning/);
    await expect(page.locator('.bk-info p')).not.toBeEmpty();
    await page.getByRole('button', { name: 'Forward' }).click();
    await expect(page.locator('.bk-now')).toContainText('6.d4');
    await page.evaluate(() => window.scrollTo(0, 0)); // a tap while the page fills can scroll it
    const [board, table, tabs] = await Promise.all(['.bk-board-box', '.bk-table', '#tabs'].map((s) => page.locator(s).boundingBox()));
    expect(board.y + board.height).toBeLessThan(table.y);
    expect(table.y + table.height).toBeLessThanOrEqual(tabs.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(393);

    await page.goBack();
    await expect(page.locator('.bk-contents')).toBeVisible();
  });

  test('puts the board beside the table on a computer, and finds a named line', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await show(page);
    const [board, table, rail] = await Promise.all(['.bk-board-box', '.bk-table', '.bk-rail'].map((s) => page.locator(s).boundingBox()));
    expect(board.x).toBeGreaterThan(table.x + table.width);
    expect(rail.x + rail.width).toBeLessThan(table.x);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.bk-now')).toContainText('4…Bxb4');

    await page.getByRole('button', { name: '‹ All openings' }).click();
    await page.getByLabel('Search every opening').fill('fried liver');
    await page.locator('.bk-line').first().click();
    await expect(page.locator('.bk-info h3')).toContainText('Fried Liver');
    await page.getByRole('button', { name: 'Explore', exact: true }).click();
    await expect(page.locator('.tree')).toContainText('Nxf7');
    await page.goBack();
    await expect(page.locator('.bk-info h3')).toContainText('Fried Liver');
  });

  test('starts with the main openings, their key positions, masters’ moves and games', async ({ page }) => {
    await open(page);
    await tab(page, 'study');
    await page.getByRole('button', { name: 'All openings', exact: true }).click();
    await page.locator('.bk-card', { hasText: 'Italian Game' }).click();

    await page.locator('.bk-keys .chip').first().click();
    await expect(page.locator('.bk-now')).toContainText('key position');

    // Any move masters play can be followed off the table, and back.
    await page.locator('.bk-table thead button').first().click();
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await page.locator('.bk-next-mv', { hasText: 'Nf3' }).click();
    await expect(page.locator('.bk-now')).toContainText('off the table');
    await expect(page.locator('.bk-next-mv').first()).toBeVisible();

    // A real game steps on past the end of the table's line.
    const game = page.locator('.bk-game').first();
    await game.click();
    await expect(game).toHaveClass(/on/);
    const at = await page.locator('.bk-now').textContent();
    await page.getByRole('button', { name: 'Forward' }).click();
    await expect(page.locator('.bk-now')).not.toHaveText(at);
  });
});

test.describe('offline', () => {
  test.use({ serviceWorkers: 'allow' });
  test('opens without a connection once it has been installed', async ({ page, context }) => {
    await open(page);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload();
    await expect(today(page)).toBeVisible();
  });
});

test('two devices keep each other up to date without being asked', async ({ browser }) => {
  // One GitHub account, kept here: nothing leaves the test.
  let gist = null;
  const device = async () => {
    const context = await browser.newContext();
    await context.route('https://api.github.com/**', async (route) => {
      const r = route.request();
      if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (r.method() !== 'GET') gist = { id: 'G', description: 'Chess Study sync (written by the app; do not edit)', files: r.postDataJSON().files };
      const list = r.url().includes('per_page');
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: list ? [gist].filter(Boolean) : gist });
    });
    const page = await context.newPage();
    await open(page);
    await page.locator('#gear').click();
    const token = page.getByPlaceholder(/github_pat/);
    await token.fill('test');
    await token.blur();
    await tab(page, 'today');
    return page;
  };

  const phone = await device();
  await phone.evaluate(() => new Promise((resolve) => {
    const open = indexedDB.open('chess-study');
    open.onsuccess = () => {
      const tx = open.result.transaction('srs', 'readwrite');
      const all = tx.objectStore('srs').getAll();
      all.onsuccess = () => tx.objectStore('srs').put({ ...all.result[0], seen: true, reps: 3, interval: 9, due: Date.now() + 9e8, lastReview: Date.now() });
      tx.oncomplete = () => { open.result.close(); resolve(); };
    };
  }));
  await phone.reload();
  await expect.poll(() => gist && JSON.parse(gist.files['chess-study-sync.json'].content).srs.filter((c) => c.seen).length, { timeout: 15000 }).toBe(1);

  const computer = await device();
  expect(await learned(computer)).toBe(0);
  await computer.reload();
  await expect.poll(() => learned(computer), { timeout: 15000 }).toBe(1);
});

test.describe('drills and lessons on a phone', () => {
  // An iPhone's screen, and the smallest one the app is meant for.
  for (const viewport of [{ width: 393, height: 760 }, { width: 375, height: 667 }]) {
    test(`fit on a ${viewport.width}x${viewport.height} screen, with the buttons in view`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await open(page);
      // Nothing to scroll, and the button is above the tab bar.
      const fits = async (button) => {
        await expect(button).toBeVisible();
        const [box, tabs, board] = await Promise.all([button, page.locator('#tabs'), page.locator('cg-board')].map((l) => l.boundingBox()));
        expect(box.y + box.height).toBeLessThanOrEqual(tabs.y);
        expect(board.y).toBeGreaterThanOrEqual(0);
        expect(board.y + board.height).toBeLessThan(box.y);
        await page.mouse.wheel(0, 400);
        expect(await page.evaluate(() => [window.scrollY, document.documentElement.scrollHeight - window.innerHeight])).toEqual([0, 0]);
      };
      const hint = page.getByRole('button', { name: 'Hint', exact: true });

      await startDrill(page);
      await fits(hint);
      await move(page, 'e2', 'e4');
      // The next move is played on the same board, after the text below it has changed.
      await expect(page.locator('.line-ask')).toHaveText('Play the knight to f3.');
      await fits(hint);
      await move(page, 'g1', 'f3');
      await expect(page.locator('.line-ask')).toHaveText('Play the bishop to c4.');
      await fits(hint);
    });
  }
});

// The other checks run without motion; this one looks at a lesson as it moves.
test('answers are seen and counted, and pages settle where they belong', async ({ page }) => {
  await open(page);
  await startDrill(page);
  await move(page, 'e2', 'e4');
  await expect(page.locator('.fx.good')).toBeAttached();
  await expect(page.locator('.fx')).toHaveCount(0);
  await expect(page.locator('.line-ask')).toHaveText('Play the knight to f3.');
  await move(page, 'h2', 'h3');
  await expect(page.locator('.cg-wrap-outer.shake')).toBeAttached();
  await tab(page, 'games');
  await expect(page.locator('main > .rise')).toHaveCount(0);
  await expect(page.locator('main > .card').first()).toHaveCSS('opacity', '1');
});
