import { describe, it, expect } from 'vitest';
import {
  gameMistakes, mistakeList, readyMistakes, mistakePosition, goodEnough, gradeMistake, loadMistakes,
  reviewBatch, runningBatch, waitingForReview,
} from '../src/mistakes.js';
import { gameNodes } from '../src/chesscom.js';
import { reviewGame } from '../src/review.js';
import { putGame, allGames, exportBackup, getSetting } from '../src/db.js';
import { mergeData, syncPayload } from '../src/sync.js';

// 2...Nf6?? leaves e5... and 3.Qxe5+; White (me) then misses it with 3.a3.
const pgn = '1. e4 e5 2. Qh5 Nf6 3. a3 Nxh5 *';
function game(id = 'g', extra = {}) {
  const nodes = gameNodes(pgn);
  const a = {
    evals: [0.3, 0.3, 0.3, 0, 1.5, -8, -9], mates: nodes.map(() => null),
    pvs: [['e2e4'], ['e7e5'], ['g1f3'], ['b8c6'], ['h5e5', 'f8e7'], ['f6h5'], ['g1f3']],
  };
  const { flags } = reviewGame(nodes, a, 'white');
  return { id, pgn, myColor: 'white', white: 'me', black: 'you', endTime: 1, deviation: { type: 'none' }, analysis: { version: 2, ...a, flags }, ...extra };
}

describe('mistakes from my games', () => {
  it('takes my mistakes from reviewed games only', () => {
    expect(gameMistakes(game()).map((m) => m.flag.played)).toEqual(['a3']);
    expect(gameMistakes(game('h', { analysis: null }))).toEqual([]);
    expect(gameMistakes(game('h', { myColor: null }))).toEqual([]);
  });

  it('gives the position, the better move and the reason', () => {
    const p = mistakePosition(gameMistakes(game())[0]);
    expect(p.fen).toMatch(/ w KQkq/);
    expect(p).toMatchObject({ prev: { san: 'Nf6' }, played: { san: 'a3' }, best: { san: 'Qxe5+', uci: 'h5e5' } });
    expect(p.text).toMatch(/a3/);
    expect(p.better).toMatch(/Qxe5/);
  });

  it('accepts other good moves', () => {
    expect(goodEnough('white', 1.5, 1.2)).toBe(true);
    expect(goodEnough('white', 1.5, -3)).toBe(false);
    expect(goodEnough('black', -1.5, 3)).toBe(false);
  });

  it('repeats a position later, sooner after a miss', async () => {
    await putGame(game());
    let [m] = await loadMistakes();
    expect(readyMistakes([m])).toHaveLength(1);
    m = await gradeMistake(m, false);
    m = await gradeMistake(m, true);
    [m] = await loadMistakes();
    expect(m).toMatchObject({ seen: true, interval: 1, lapses: 1 });
    expect(readyMistakes([m])).toEqual([]);
    expect(readyMistakes([m], Date.now() + 2 * 86400e3)).toHaveLength(1);
  });

  it('shows due positions before new ones', () => {
    const list = mistakeList([game('a'), game('b')], { 'b|4': { seen: true, due: 5 } });
    expect(readyMistakes(list, 10).map((m) => m.id)).toEqual(['b|4', 'a|4']);
  });

  it('follows me between devices, the last review of each position winning', async () => {
    await putGame(game());
    await gradeMistake((await loadMistakes())[0], true);
    const local = await exportBackup();
    const at = local.settings.mistakeCards['g|4'].lastReview;
    const remote = { ...local, settings: { mistakeCards: { 'g|4': { reps: 7, lastReview: at + 1 }, 'x|1': { reps: 1, lastReview: 1 } } } };
    const m = syncPayload(mergeData(local, remote));
    expect(m.settings.mistakeCards).toMatchObject({ 'g|4': { reps: 7 }, 'x|1': { reps: 1 } });
    expect(await getSetting('mistakeCards')).toHaveProperty('g|4');
  });
});

describe('reviewing several games', () => {
  const engine = { analyse: async () => [{ score: 0, pv: ['a2a3'] }] };

  it('reviews them one after another, and stops when asked', async () => {
    for (const id of ['a', 'b', 'c']) await putGame(game(id, { analysis: null }));
    const waiting = waitingForReview(await allGames());
    expect(waiting).toHaveLength(3);
    const done = await reviewBatch(engine, waiting, { depth: 1, onChange: (b) => { if (b.done === 2) b.stopping = true; } });
    expect(done).toBe(2);
    expect(waitingForReview(await allGames())).toHaveLength(1);
    expect(runningBatch()).toBe(null);
  });

  it('can start again after the engine failed', async () => {
    await putGame(game('a', { analysis: null }));
    const broken = { analyse: async () => { throw new Error('no engine'); } };
    await expect(reviewBatch(broken, await allGames(), { depth: 1 })).rejects.toThrow('no engine');
    expect(runningBatch()).toBe(null);
  });
});
