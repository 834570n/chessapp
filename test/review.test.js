import { describe, it, expect } from 'vitest';
import { gameNodes } from '../src/chesscom.js';
import { reviewGame, winPercent, describeEval, keyMoments } from '../src/review.js';

// analysis as analyzeGameMoves stores it: one entry per position (ply 0 = start).
const an = (evals, pvs, mates = []) => ({ version: 2, evals, pvs, mates });

describe('winPercent', () => {
  it('is 50 at equality and saturates for big advantages', () => {
    expect(winPercent(0)).toBe(50);
    expect(winPercent(10)).toBeGreaterThan(97);
    expect(winPercent(-100)).toBeLessThan(1);
  });
  it('describes the eval from one side', () => {
    expect(describeEval(0.1, 'white')).toBe('about equal');
    expect(describeEval(-9, 'white')).toBe('losing');
    expect(describeEval(-9, 'black')).toBe('winning');
  });
});

describe('reviewGame', () => {
  it('explains a blunder that allows mate', () => {
    const nodes = gameNodes('1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#');
    const a = an([0.3, 0.3, 0.3, 0.2, 0.1, 0, 100, 100],
      [['e7e5'], ['g1f3'], ['b8c6'], ['g1f3'], ['g7g6'], ['g7g6'], ['h5f7'], []],
      [null, null, null, null, null, null, 1, null]);
    const r = reviewGame(nodes, a, 'black');
    const m = r.moments.find((x) => x.ply === 5);
    expect(m.severity).toBe('blunder');
    expect(m.mine).toBe(true);
    expect(m.text).toMatch(/mate/i);
    expect(m.text).toMatch(/Qxf7#/);
    expect(m.better).toMatch(/g6/);
    expect(r.flags.map((f) => f.ply)).toEqual([5]);
  });

  it('names the piece left en prise and the move that wins it', () => {
    const nodes = gameNodes('1. e4 e5 2. Nf3 Qh4 3. Nxh4');
    const a = an([0.3, 0.3, 0.3, 0.3, 9, 9], [['e2e4'], ['e7e5'], ['g1f3'], ['b8c6'], ['f3h4', 'g7g5'], []]);
    const m = reviewGame(nodes, a, 'black').moments.find((x) => x.ply === 3);
    expect(m.severity).toBe('blunder');
    expect(m.text).toMatch(/queen/);
    expect(m.text).toMatch(/Nxh4/);
    expect(m.text).toMatch(/undefended/);
  });

  it('praises punishing the opponent and flags a missed chance', () => {
    const punished = reviewGame(gameNodes('1. e4 e5 2. Nf3 Qh4 3. Nxh4'),
      an([0.3, 0.3, 0.3, 0.3, 9, 9], [['e2e4'], ['e7e5'], ['g1f3'], ['b8c6'], ['f3h4', 'g7g5'], []]), 'white');
    const good = punished.moments.find((x) => x.ply === 4);
    expect(good.severity).toBe('good');
    expect(good.text).toMatch(/queen/);
    // The opponent's blunder is a moment too, explained from their side.
    expect(punished.moments.find((x) => x.ply === 3).mine).toBe(false);

    const missed = reviewGame(gameNodes('1. e4 e5 2. Nf3 Qh4 3. Nc3'),
      an([0.3, 0.3, 0.3, 0.3, 9, -0.2], [['e2e4'], ['e7e5'], ['g1f3'], ['b8c6'], ['f3h4', 'g7g5'], ['b8c6']]), 'white');
    const m = missed.moments.find((x) => x.ply === 4);
    expect(m.severity).toBe('blunder');
    expect(m.better).toMatch(/Nxh4/);
    expect(m.better).toMatch(/queen/);
    expect(m.text).toMatch(/missed/i);
  });

  it('ignores small swings and moves in already decided positions', () => {
    const nodes = gameNodes('1. e4 e5 2. Nf3 Nc6');
    // +12 to +9 for White is a big drop in pawns but still completely winning.
    const r = reviewGame(nodes, an([9, 9, 12, 9, 9], [['e2e4'], ['e7e5'], ['g1f3'], ['f1b5'], []]), 'white');
    expect(r.moments).toEqual([]);
  });

  it('works with analyses saved before engine lines were kept', () => {
    const nodes = gameNodes('1. e4 e5 2. Nf3 Qh4 3. Nxh4');
    const r = reviewGame(nodes, { evals: [0.3, 0.3, 0.3, 0.3, 9, 9], flags: [] }, 'black');
    const m = r.moments.find((x) => x.ply === 3);
    expect(m.severity).toBe('blunder');
    expect(m.text).toMatch(/re-analy/i);
  });
});

describe('keyMoments', () => {
  it('keeps your inaccuracies and mistakes, opponents\' mistakes, and the book exit, in order', () => {
    const moments = [
      { ply: 9, severity: 'inaccuracy', mine: false },
      { ply: 4, severity: 'inaccuracy', mine: true },
      { ply: 12, severity: 'blunder', mine: false },
    ];
    expect(keyMoments(moments, 6).map((m) => m.ply)).toEqual([4, 6, 12]);
  });
});
