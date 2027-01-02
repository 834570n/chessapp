// What the layout and theme checks share: phones to test on, a long real game, and the app opened
// on one of them with shortcuts for its buttons.
import { test as base, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { audit } from './audit.js';
import { boardFlaws } from './boards.js';
import { openApp } from './start.js';
import { spacing } from './spacing.js';
import { gameNodes } from '../src/chesscom.js';
import { fenKey } from '../src/pgn.js';
import { reviewGame } from '../src/review.js';
import { stageLines } from '../src/plan.js';
import { PATH } from '../src/path.js';
import { PLANS } from '../src/plans.js';

export { expect };
const PHONES = {
  // Sizes in CSS pixels; insets are what the notch and the home bar take in the installed app.
  iphone: { width: 393, height: 852, insets: { t: 59, b: 34 } },
  small: { width: 375, height: 667, insets: {} },
  desktop: { width: 1280, height: 800, insets: {}, mobile: false },
  sideways: { width: 852, height: 393, insets: { l: 59, r: 59, b: 21 } },
};

// A long real game, and the same one reviewed, with a mistake every few moves.
const PGN = readFileSync(new URL('../public/data/gm_starter.pgn', import.meta.url), 'utf8').split(/\n\n(?=\[Event )/)[0];
const nodes = gameNodes(PGN);
export const SANS = nodes.slice(1).map((n) => n.san);
export function reviewedGame(id, extra = {}) {
  const analysis = {
    version: 2,
    evals: nodes.map((n, i) => [0.2, 0.4, 0.1, 2.6, 2.4, -0.3, -3.1, -2.8][i % 8]),
    mates: nodes.map(() => null),
    pvs: nodes.map((n, i) => { const moves = new Chess(n.fen).moves({ verbose: true }); const m = moves.find((x) => x.san !== SANS[i] && x.captured) || moves.find((x) => x.san !== SANS[i]) || moves[0]; return m ? [m.from + m.to + (m.promotion || '')] : []; }),
  };
  analysis.flags = reviewGame(nodes, analysis, 'white').flags;
  return {
    id, pgn: PGN, myColor: 'white', white: 'EastonTheKnightRider', black: 'averyveryverylongusername', score: 0, timeClass: 'rapid', timeControl: '600+5', myResult: 'checkmated', whiteRating: 812, blackRating: 1020,
    endTime: 1.7e12, eco: 'Italian-Game-Giuoco-Pianissimo-Variation', deviation: { type: 'none' }, analysis, ...extra,
  };
}

// Your moves and your opponent's in a line of the lessons: ["e2e4", …].
const COURSE = JSON.parse(readFileSync(new URL('../public/data/course.json', import.meta.url), 'utf8'));
export function lineMoves(name) {
  const line = COURSE.lines.find((l) => l.name === name);
  const game = new Chess();
  return line.moves.split(' ').map((san) => { const m = game.move(san.replace(/\?+$/, '')); return m.from + m.to; });
}
// White's positions in a line of White's (Black's are cards of the other side's openings).
const linePositions = (name) => {
  const game = new Chess();
  return COURSE.lines.find((l) => l.name === name).moves.split(' ').flatMap((san) => { const mine = game.turn() === 'w'; const key = fenKey(game.fen()); game.move(san.replace(/\?+$/, '')); return mine ? key : []; });
};
// Every position of yours in an opening's lines, by where the pieces stand: the moves that are right there.
const placement = (fen) => { const at = []; fen.split(' ')[0].split('/').forEach((row, r) => { let x = 0; for (const c of row) { if (/\d/.test(c)) x += Number(c); else at.push(`${'abcdefgh'[x++]}${8 - r}${c}`); } }); return at.sort().join(' '); };
const openingMoves = (unit) => {
  const keys = new Set(); const answers = new Map(); const { side } = PATH.find((u) => u.id === unit);
  for (const l of COURSE.lines.filter((x) => x.unit === unit)) {
    const game = new Chess();
    for (const san of l.moves.split(' ')) {
      const mine = game.turn() === side[0]; const fen = game.fen(); const m = game.move(san.replace(/\?+$/, ''));
      if (mine) { keys.add(fenKey(fen)); answers.set(placement(fen), m.from + m.to); }
    }
  }
  return { keys: [...keys], answers, side };
};
// The line a new player learns first, by the order of the plan.
export const FIRST_LINE = stageLines(new Map([['italian', COURSE.lines.filter((l) => l.unit === 'italian').map((l) => ({ ...l, own: [{}] }))]]), PLANS['italian-kid'].stages)[0].lines[0].name;

export const test = base.extend({
  phone: [async ({}, use, info) => { await use(PHONES[info.project.metadata.phone]); }, { scope: 'test' }],
  app: async ({ browser, phone }, use, info) => {
    const context = await browser.newContext({
      viewport: { width: phone.width, height: phone.height }, hasTouch: phone.mobile !== false, isMobile: phone.mobile !== false, serviceWorkers: 'block', deviceScaleFactor: phone.mobile === false ? 1 : info.project.metadata.phone === 'iphone' ? 3 : 2, // a real phone's: some gaps show only there
      reducedMotion: 'reduce', // still pictures: motion.spec.js looks at the moving ones
      baseURL: info.project.use.baseURL,
    });
    // Test browsers have no notch: set the app's own variables for it.
    await context.addInitScript((insets) => document.addEventListener('DOMContentLoaded', () => {
      for (const [side, px] of Object.entries(insets)) document.documentElement.style.setProperty(`--inset-${side}`, `${px}px`);
    }), phone.insets);
    if (process.env.THEME) await context.addInitScript((id) => { if (!localStorage.getItem('theme')) localStorage.setItem('theme', id); }, process.env.THEME);
    // No outside services: the explorer shows its offline message.
    await context.route((url) => url.hostname !== 'localhost', (r) => r.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let n = 0;
    const pictured = new Set();
    const button = (label, exact = true) => page.getByRole('button', { name: label, exact });
    const app = {
      page,
      button,
      // One of the short lines on Today, by its title.
      row: (title) => page.locator('.also-row', { hasText: title }),
      open: () => openApp(page),
      tab: async (id) => {
        await page.locator(`#tabs [data-tab=${id === 'library' ? 'games' : id}]`).click();
        if (id === 'library') await page.locator('.page-tabs .chip', { hasText: 'Library' }).click(); // a page of My Games
      },
      put: (store, entries) => page.evaluate(([name, items]) => new Promise((resolve, reject) => {
        const req = indexedDB.open('chess-study');
        req.onsuccess = () => {
          const tx = req.result.transaction(name, 'readwrite');
          for (const [key, value] of items) { if (name === 'settings') tx.objectStore(name).put(value, key); else tx.objectStore(name).put(value); }
          tx.oncomplete = () => { req.result.close(); resolve(); };
          tx.onerror = () => reject(tx.error);
        };
      }), [store, entries]),
      setting: (key) => page.evaluate((k) => new Promise((resolve, reject) => {
        const req = indexedDB.open('chess-study');
        req.onsuccess = () => { const got = req.result.transaction('settings').objectStore('settings').get(k); got.onsuccess = () => { req.result.close(); resolve(got.result); }; got.onerror = () => reject(got.error); };
      }), key),
      // Checks the screen as it is, and scrolled to its end. On a desktop only the spacing.
      check: async (name, { end = true } = {}) => {
        await page.evaluate(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); }));
        const shot = async (part) => { if (process.env.LAYOUT_SHOTS) await page.screenshot({ fullPage: !!process.env.LAYOUT_FULL, path: `${process.env.LAYOUT_SHOTS}/${info.project.metadata.phone}-${info.title.replace(/\W+/g, '-').slice(0, 24)}-${String(++n).padStart(2, '0')}-${name.replace(/\W+/g, '-')}${part}.png` }); };
        await page.evaluate(() => window.scrollTo(0, 0));
        const even = await page.evaluate(spacing);
        if (phone.mobile === false) { await shot(''); expect.soft(even, name).toEqual([]); return; }
        const found = [...await page.evaluate(audit), ...even];
        // How the boards are drawn, in Safari's engine: the one an iPhone has, and the one that gets it wrong.
        // Once for boards of one size, place, theme and kinds of marks: a picture takes a while.
        if (info.project.name === 'layout iphone (Safari)') {
          const boards = await page.evaluate(() => JSON.stringify([document.documentElement.dataset.theme, !!document.querySelector('.vision-cover:not([hidden])'), ...[...document.querySelectorAll('cg-board')].map((b) => { const { x, y, width } = b.getBoundingClientRect(); return [x, y, width, ...new Set([...b.querySelectorAll('square')].map((q) => q.className))]; })]));
          if (!pictured.has(boards)) { pictured.add(boards); found.push(...(await boardFlaws(page)).flaws); }
        }
        await shot('');
        if (end && await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 1)) {
          await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
          await page.evaluate(() => new Promise((r) => { requestAnimationFrame(r); }));
          found.push(...(await page.evaluate(audit)).filter((f) => !found.includes(f)).map((f) => `at the end: ${f}`));
          await page.evaluate(() => window.scrollTo(0, 0));
        }
        if (process.env.LAYOUT_SHOTS) for (const f of found) console.log(`${info.project.metadata.phone} | ${name} | ${f}`);
        // A long list of moves may scroll, and so may a very long text on a small phone.
        expect.soft(found.filter((f) => !f.includes('NOTE ') || (info.project.metadata.phone === 'iphone' && f.includes('play-text'))), name).toEqual([]);
      },
      // Taps a move in the Branches panel, scrolled to between the board and the tabs.
      branch: async (move, b = page.locator('.br-move', { hasText: move }).first()) => {
        await b.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - innerHeight * 0.72));
        await b.click();
      },
      // Plays a move ("e2e4") by tapping, whichever way the board is turned.
      // Then lets the app take it in, which it does a moment after the tap: a square tapped before
      // that is forgotten again. No finger is that quick, but a test is.
      move: async (uci) => { await app.tapSquare(uci.slice(0, 2)); await app.tapSquare(uci.slice(2, 4)); await page.evaluate(() => new Promise((r) => { setTimeout(r, 20); })); },
      tapSquare: async (sq) => {
        const box = await page.locator('cg-board').boundingBox();
        const black = await page.locator('.cg-wrap.orientation-black').count() > 0;
        let x = sq.charCodeAt(0) - 97; let y = 8 - Number(sq[1]);
        if (black) { x = 7 - x; y = 7 - y; }
        const at = [box.x + (x + 0.5) * box.width / 8, box.y + (y + 0.5) * box.height / 8];
        await (phone.mobile === false ? page.mouse.click(...at) : page.touchscreen.tap(...at));
      },
      // Changes the drill cards: all that were learned are due now, the first `n` were missed often,
      // or those of the positions `keys` are learned. Tells the app, as another tab would.
      cards: (change, n = 0, keys = [], side = 'white') => page.evaluate(([kind, count, known, color]) => new Promise((resolve, reject) => {
        const req = indexedDB.open('chess-study');
        req.onsuccess = () => {
          const tx = req.result.transaction('srs', 'readwrite');
          const store = tx.objectStore('srs');
          store.getAll().onsuccess = (e) => {
            const cards = e.target.result;
            if (kind === 'due') for (const c of cards.filter((x) => x.seen)) store.put({ ...c, due: Date.now() - 1000 });
            else if (kind === 'learned') for (const c of cards.filter((x) => x.color === color && known.includes(x.key))) store.put({ ...c, seen: true, reps: 1, interval: 3, due: Date.now() + 2e8 });
            else for (const c of cards.sort((a, b) => a.ply - b.ply).filter((x) => x.color === 'white').slice(0, count)) store.put({ ...c, seen: true, lapses: 4, reps: 1, interval: 1, due: Date.now() + 864e5, mistakes: [{ san: 'h3', at: Date.now() }] });
          };
          tx.oncomplete = () => { req.result.close(); const tabs = new BroadcastChannel('off-book-cards'); tabs.postMessage('written'); tabs.close(); setTimeout(resolve); };
          tx.onerror = () => reject(tx.error);
        };
      }), [change, n, keys, side]),
      // `name` is a line you play as White.
      learned: (name) => app.cards('learned', 0, linePositions(name)),
      // All of an opening, and a move of it for the position on the board.
      knowOpening: (unit) => app.cards('learned', 0, openingMoves(unit).keys, openingMoves(unit).side),
      knownMove: async (unit) => openingMoves(unit).answers.get((await page.evaluate(() => [...document.querySelectorAll('cg-board piece:not(.ghost):not(.fading)')].map((p) => { const [c, r] = p.cgPiece.split(' '); const l = r === 'knight' ? 'n' : r[0]; return p.cgKey + (c === 'white' ? l.toUpperCase() : l); }))).sort().join(' ')),
      missed: (count) => app.cards('missed', count),
      // Waits until the lesson asks for the next move of yours.
      asked: async (text = /^(Play|Take|Castle|What|You know|Your repertoire)/) => {
        await expect(page.locator('.line-ask')).toHaveText(text);
        await expect(button('Hint')).toBeEnabled();
      },
      // The move an arrow on the board shows.
      arrow: async () => {
        const line = page.locator('.cg-shapes line').first();
        await line.waitFor({ state: 'attached' });
        const black = await page.locator('.cg-wrap.orientation-black').count() > 0;
        const at = await line.evaluate((l) => ['x1', 'y1', 'x2', 'y2'].map((a) => Math.round(+l.getAttribute(a) + 3.5)));
        const sq = (x, y) => (black ? 'hgfedcba'[x] + (y + 1) : 'abcdefgh'[x] + (8 - y));
        return sq(at[0], at[1]) + sq(at[2], at[3]);
      },
    };
    await use(app);
    expect(errors).toEqual([]);
    await context.close();
  },
});
