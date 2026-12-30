// Moving fast: your pieces can be picked up, and moved, while the other side is still moving.
import { test, expect } from '@playwright/test';
import { openApp } from './start.js';
import { test as phoneTest, FIRST_LINE, lineMoves } from './fixtures.js';

test.beforeEach(({ page }) => { page.on('pageerror', (e) => { throw e; }); });

const ask = (page) => page.locator('.line-ask');

async function startLesson(page) {
  await openApp(page);
  await page.locator('.today-card').getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.locator('.line-kicker')).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(ask(page)).toHaveText('Play the pawn to e4.');
}

async function squares(page) {
  const box = await page.locator('cg-board').boundingBox();
  return (sq) => [box.x + ((sq.charCodeAt(0) - 97 + 0.5) * box.width) / 8, box.y + ((8 - Number(sq[1]) + 0.5) * box.height) / 8];
}

// A mouse, and a finger as the browser reports it.
async function pointer(page, kind) {
  const at = await squares(page);
  if (kind === 'mouse') return { down: async (sq) => { await page.mouse.move(...at(sq)); await page.mouse.down(); }, to: (sq) => page.mouse.move(...at(sq), { steps: 3 }), up: () => page.mouse.up() };
  const cdp = await page.context().newCDPSession(page);
  const send = (type, sq) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: sq ? [{ x: at(sq)[0], y: at(sq)[1] }] : [] });
  return { down: (sq) => send('touchStart', sq), to: (sq) => send('touchMove', sq), up: () => send('touchEnd') };
}
const drag = async (p, from, to) => { await p.down(from); await p.to(to); await p.up(); };

for (const kind of ['mouse', 'finger']) {
  test(`a piece held by ${kind} while the other side moves can be put down after`, async ({ page }) => {
    await startLesson(page);
    const p = await pointer(page, kind);
    await drag(p, 'e2', 'e4');
    await p.down('g1');
    await p.to('g3');
    await expect(page.locator('piece.dragging')).toHaveCount(1);
    await expect(ask(page)).toHaveText('Play the knight to f3.'); // Black has moved meanwhile
    await expect(page.locator('piece.dragging')).toHaveCount(1);
    await p.to('f3');
    await p.up();
    await expect(ask(page)).toHaveText('Play the bishop to c4.');
  });

  test(`moves made early by ${kind} are played when it is your turn`, async ({ page }) => {
    await startLesson(page);
    const p = await pointer(page, kind);
    await drag(p, 'e2', 'e4');
    await drag(p, 'g1', 'f3');
    await expect(page.locator('square.current-premove')).toHaveCount(2);
    await expect(ask(page)).toHaveText('Play the bishop to c4.');
    await expect(page.locator('square.current-premove')).toHaveCount(0);
  });
}

test('a pre-move is tapped too, taken back by a tap elsewhere, and dropped when it is not legal', async ({ page }) => {
  await startLesson(page);
  const at = await squares(page);
  const tap = (sq) => page.touchscreen.tap(...at(sq));
  await tap('e2'); await tap('e4');
  await tap('f1'); await tap('a6');
  await expect(page.locator('square.current-premove')).toHaveCount(2);
  await tap('d5');
  await expect(page.locator('square.current-premove')).toHaveCount(0);
  await expect(ask(page)).toHaveText('Play the knight to f3.');
  await tap('g1'); await tap('f3');
  await tap('a1'); await tap('a5'); // the pawn on a2 is in the way
  await expect(ask(page)).toHaveText('Play the bishop to c4.');
  await expect(page.locator('square.current-premove')).toHaveCount(0);
  await tap('f1'); await tap('c4');
  await expect(ask(page)).not.toHaveText('Play the bishop to c4.');
});

test('a practice game takes a pre-move while the opponent thinks, and says when it was ruled out', async ({ page }) => {
  await openApp(page);
  await page.locator('.also-row', { hasText: 'Play a slow game' }).click();
  await page.locator('.also-row', { hasText: 'Practice game' }).click();
  await page.locator('select').first().selectOption('italian');
  await page.locator('.btn.big').click();
  await expect(page.locator('cg-board')).toBeVisible();
  const p = await pointer(page, 'mouse');
  await drag(p, 'e2', 'e4');
  await drag(p, 'a1', 'a5');
  await expect(page.locator('.practice-coach')).toContainText('That rules out the move you had ready.');
  await drag(p, 'g1', 'f3');
  await drag(p, 'a2', 'a3');
  await expect(page.locator('.practice-moves')).toContainText(/2\. Nf3 \S+ 3\. a3/);
});

test('leaving "Play through" between two moves breaks nothing', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('.today-card')).toBeVisible();
  await page.locator('#tabs [data-tab=drill]').click();
  await page.locator('.also-row', { hasText: 'One opening' }).click();
  await page.locator('select').selectOption({ index: 0 });
  await page.getByRole('button', { name: 'Play through' }).click();
  const p = await pointer(page, 'mouse');
  await drag(p, 'd2', 'd4'); // seen from Black's side: ...e5
  await expect(page.locator('.drill-info .ok')).toHaveText('✓ e5');
  await page.getByRole('button', { name: '‹ Drill' }).click();
  await expect(page.locator('.drill-top')).toBeVisible();
  await page.waitForTimeout(700); // longer than the pause that was running
});

phoneTest('a perfect run as fast as you can tap', async ({ app }) => {
  await app.open();
  await app.button('Start').click();
  await app.button('Start').click();
  await app.asked(); // its cards are made now
  await app.learned(FIRST_LINE);
  await app.tab('drill');
  await app.page.locator('.mode', { hasText: 'Perfect run' }).click();
  await expect(app.page.locator('cg-board')).toBeVisible();
  const mine = lineMoves(FIRST_LINE).filter((_, i) => i % 2 === 0);
  for (const [i, uci] of mine.entries()) {
    await app.move(uci); // at once after the last one, so before the answer to it
    await expect(app.page.locator('.challenge .count')).toHaveText(String(i + 1));
  }
});

phoneTest('an exam takes pre-moves, and still shows the right move after a miss', async ({ app }) => {
  const { page, button } = app;
  await app.open();
  await app.row('Progress').click();
  await app.knowOpening('italian');
  await button('‹ Today').click();
  await app.row('Progress').click();
  await page.locator('[data-page=openings]').click();
  await page.locator('[data-unit=italian]').click();
  await button('Start exam').click();
  await app.move('e2e4'); // before the line has begun
  await expect(page.locator('.line-ask')).toHaveText('✓ 1.e4');
  await expect(page.locator('.line-ask')).toHaveText('Your move');
  await app.move('h2h3');
  await expect(page.locator('.line-ask')).toHaveText(/^✗ h3/);
  const missed = Date.now();
  await app.move('a2a3');
  await expect(page.locator('.exam-tally')).toContainText('3 of', { timeout: 10000 });
  expect(Date.now() - missed).toBeGreaterThan(1000);
});

phoneTest('a review of the other side starts on a clean board', async ({ app }) => {
  const { page, button } = app;
  await app.open();
  // Two reviews of one move each: 1.e4 e5 as Black, then 1.e4 as White.
  await page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('chess-study');
    req.onsuccess = () => {
      const tx = req.result.transaction('srs', 'readwrite');
      const store = tx.objectStore('srs');
      store.getAll().onsuccess = (e) => {
        const first = (color, uci) => e.target.result.filter((c) => c.color === color && c.uci === uci).sort((a, b) => a.ply - b.ply)[0];
        store.put({ ...first('black', 'e7e5'), seen: true, reps: 1, interval: 3, due: Date.now() - 2000 });
        store.put({ ...first('white', 'e2e4'), seen: true, reps: 1, interval: 3, due: Date.now() - 1000 });
      };
      tx.oncomplete = () => { req.result.close(); const tabs = new BroadcastChannel('off-book-cards'); tabs.postMessage('written'); tabs.close(); setTimeout(resolve); };
      tx.onerror = () => reject(tx.error);
    };
  }));
  await app.tab('drill');
  await page.locator('.btn.big, .drill-top .btn.accent').first().click();
  await expect(page.locator('.play-title')).toHaveText('Review 1 of 2');
  await app.asked();
  await app.move('e7e5');
  await expect(page.locator('.cg-custom-svgs text')).toHaveText('✓');
  await button('Next line').click();
  await expect(page.locator('.play-title')).toHaveText('Review 2 of 2');
  await app.asked();
  await page.waitForTimeout(500); // the pieces have settled
  await expect(page.locator('.cg-custom-svgs text')).toHaveCount(0);
});
