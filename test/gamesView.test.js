// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

// The board and the engine need a real browser; the view around them does not.
const reviews = vi.hoisted(() => []);
vi.mock('../src/engine.js', () => ({
  engine: { start: async () => {}, stop() {}, analyse: (fen) => new Promise((resolve) => { reviews.push({ fen, resolve }); }) },
}));
vi.mock('../src/board.js', () => ({
  StudyBoard: class {
    constructor(host, opts) { this.opts = opts; this.root = opts.root; this.node = opts.startNode || opts.root; host.append('BOARD'); boards.push(this); }
    goto(n) { this.node = n; }
    destroy() { this.destroyed = true; }
  },
}));
const boards = [];

const { gamesView } = await import('../src/views/games.js');
const { putGame, getGame, putChapter } = await import('../src/db.js');

const GAME = {
  id: 'https://example.com/1', pgn: '1. e4 e5 2. Nf3 *', white: 'me', black: 'you', whiteRating: 1, blackRating: 1,
  myColor: 'white', myResult: 'win', score: 1, timeClass: 'rapid', endTime: 1, eco: '', deviation: { type: 'none' }, analysis: null,
};

const reviewButton = (root) => [...root.querySelectorAll('button')].find((b) => /analy/i.test(b.textContent));

async function openAndStart(root) {
  const view = gamesView(root, { game: GAME.id }, () => {});
  await vi.waitFor(() => expect(reviewButton(root)).toBeTruthy());
  reviewButton(root).click();
  await vi.waitFor(() => expect(reviews).toHaveLength(1));
  return view;
}

// Answer every position the review asks about until the result is stored.
async function finishReview() {
  await vi.waitFor(async () => {
    for (const r of reviews.splice(0)) r.resolve([{ score: 0.2, san: ['a3'], pv: ['a2a3'] }]);
    expect((await getGame(GAME.id)).analysis).toBeTruthy();
  });
  await new Promise((r) => setTimeout(r, 30));
}

describe('reviewing a game', () => {
  let root;
  beforeEach(async () => {
    reviews.length = 0; boards.length = 0;
    root = document.createElement('main');
    document.body.replaceChildren(root);
    await putGame(GAME);
  });

  it('finishes in the background without taking over the tab you moved to', async () => {
    const view = await openAndStart(root);
    view.destroy();
    root.replaceChildren('Drill tab');
    await finishReview();
    expect(root.textContent).toBe('Drill tab');
  });

  it('leaves you in the games list if you went back to it', async () => {
    await openAndStart(root);
    [...root.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Back to games').click();
    await vi.waitFor(() => expect(root.textContent).toContain('Sync games'));
    await finishReview();
    expect(root.textContent).toContain('Sync games');
  });

  it('shows the result at the move you had stepped to', async () => {
    await openAndStart(root);
    const at = boards[0].root.children[0].children[0];
    boards[0].goto(at);
    await finishReview();
    await vi.waitFor(() => expect(boards).toHaveLength(2));
    expect(boards[1].node.fen).toBe(at.fen);
    expect(reviewButton(root).textContent).toMatch(/^Re-analyze/);
  });

  it('picks up a running review when the game is reopened, instead of starting another', async () => {
    const view = await openAndStart(root);
    view.destroy();
    gamesView(root, { game: GAME.id }, () => {});
    await vi.waitFor(() => expect(boards).toHaveLength(2));
    expect(reviewButton(root).disabled).toBe(true);
    await finishReview();
    await vi.waitFor(() => expect(reviewButton(root).textContent).toMatch(/^Re-analyze/));
  });
});

describe('syncing two sites', () => {
  it('compares the Chess.com games even when Lichess fails', async () => {
    await putChapter({ id: 'w', set: 'white', name: 'Italian', kind: 'repertoire', orientation: 'white', pgn: '1. e4 e5 2. Nf3 *', order: 0 });
    const real = globalThis.fetch;
    const json = (body) => ({ ok: true, status: 200, json: async () => body });
    const player = (username, result) => ({ username, rating: 800, result });
    globalThis.fetch = async (u) => (String(u).includes('lichess') ? { ok: false, status: 404 }
      : String(u).endsWith('/archives') ? json({ archives: ['https://api.chess.com/a/2025/12'] })
        : json({ games: [{ rules: 'chess', url: 'c1', pgn: '1. e4 e5 2. Qh5 *', white: player('me', 'win'), black: player('you', 'resigned'), time_class: 'rapid', end_time: 1 }] }));
    const root = document.createElement('div');
    const view = gamesView(root, {}, () => {});
    try {
      await vi.waitFor(() => expect(root.querySelector('.sample-card')).toBeTruthy());
      root.querySelector('input[placeholder^="Chess.com"]').value = 'me';
      root.querySelector('input[placeholder^="Lichess"]').value = 'me';
      [...root.querySelectorAll('button')].find((b) => b.textContent === 'Sync games').click();
      await vi.waitFor(() => expect(root.querySelector('.list .badge')?.textContent).toBe('Not learned yet: 2.Qh5'), { timeout: 4000 });
      expect(document.getElementById('toast').textContent).toMatch(/1 new game.*Lichess/);
    } finally { view.destroy(); globalThis.fetch = real; }
  });
});
