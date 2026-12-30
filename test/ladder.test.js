import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { RUNGS, TOP, ladderMove, mergeLadder, moveChances, nextRung, nextSide, strength, withResult } from '../src/ladder.js';
import { practiceRecord } from '../src/practice.js';

describe('the ladder', () => {
  it('starts at 500 and goes up 100 with each win, never down', () => {
    let l = {};
    expect([nextRung(l), nextSide(l)]).toEqual([500, 'white']);
    l = withResult(l, 500, 0, 1);
    expect([nextRung(l), nextSide(l)]).toEqual([500, 'black']);
    l = withResult(withResult(l, 500, 1, 2), 500, 1, 3);
    expect(l[500]).toEqual({ won: 2, drawn: 0, lost: 1, first: 2 });
    expect(nextRung(l)).toBe(600);
    for (const elo of RUNGS) l = withResult(l, elo, 1);
    expect(nextRung(l)).toBe(TOP);
    expect(RUNGS.every((r, i) => !i || r - RUNGS[i - 1] === 100)).toBe(true);
  });

  it('merges two devices without losing or doubling a win', () => {
    const a = withResult({}, 500, 1, 5);
    const b = withResult(withResult(withResult({}, 500, 0, 1), 500, 1, 3), 600, 1, 9);
    const both = mergeLadder(a, b);
    expect(both).toEqual({ 500: { won: 1, drawn: 0, lost: 1, first: 3 }, 600: { won: 1, drawn: 0, lost: 0, first: 9 } });
    expect(mergeLadder(both, b)).toEqual(both);
    expect(mergeLadder(undefined, undefined)).toEqual({});
  });

  const lines = (chess, best) => chess.moves({ verbose: true }).map((m) => ({ pv: [m.from + m.to + (m.promotion || '')], cp: m.san === best ? 50 : -350 }));
  it('finds the best move more often the higher it is rated', () => {
    const chess = new Chess('4k3/8/8/8/8/8/4P3/R3K2R w - - 0 20');
    const chance = (elo) => moveChances(lines(chess, 'Ra7'), chess, strength(elo)).find((c) => c.uci === 'a1a7').p;
    const all = RUNGS.map(chance);
    expect(all.every((p, i) => !i || p > all[i - 1])).toBe(true);
    expect(all[0]).toBeLessThan(0.3);
    expect(all.at(-1)).toBeGreaterThan(0.95);
    expect(moveChances(lines(chess, 'Ra7'), chess, strength(900)).reduce((n, c) => n + c.p, 0)).toBeCloseTo(1);
  });

  it('gives mate when it can, and plays from your lines first', async () => {
    const chess = new Chess('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 30');
    const analyse = async () => chess.moves({ verbose: true }).map((m) => ({ pv: [m.from + m.to], ...(m.san === 'Ra8#' ? { mate: 1 } : { cp: 600 }) }));
    expect(await ladderMove({ chess, elo: 2000, analyse, random: () => 0.5 })).toBe('a1a8');
    const start = new Chess();
    const book = new Map([[start.fen().split(' ').slice(0, 4).join(' '), [{ uci: 'e2e4', weight: 1 }]]]);
    expect(await ladderMove({ chess: start, elo: 500, book, analyse: async () => { throw new Error('not needed'); }, random: () => 0.5 })).toBe('e2e4');
  });

  it('writes its games down with the rating', () => {
    expect(practiceRecord({ sans: ['e4', 'e5'], myColor: 'white', result: '1-0', opening: 'Ladder', ladder: 700, now: 5 })).toMatchObject({ ladder: 700, black: 'Computer (700)', source: 'practice', score: 1 });
  });
});
