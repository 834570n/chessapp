import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { PATH } from '../src/path.js';
import { THEMES, START_RATING, afterPuzzle, dueCards, mainTheme, mergePuzzles, newState, pickPuzzles, solver, unpack } from '../src/puzzles.js';

const all = unpack(JSON.parse(readFileSync('public/data/puzzles.json', 'utf8')));
const NOW = Date.UTC(2026, 11, 30, 12);
const DAY = 864e5;
const even = () => 0.5;

describe('the collection', () => {
  it('has enough puzzles for every level a beginner passes through', () => {
    expect(all.length).toBeGreaterThan(1500);
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
    for (let r = 700; r < 1500; r += 100) expect(all.filter((p) => p.rating >= r && p.rating < r + 100).length, r).toBeGreaterThan(40);
    for (const id of ['italian', 'italianblack', 'sicilian', 'french', 'carokann', 'scandinavian']) expect(all.filter((p) => p.unit === id).length, id).toBeGreaterThan(40);
  });

  it('can be played: legal moves that end with one of yours, and mates that are mate', () => {
    for (const p of all) {
      const game = new Chess(p.fen);
      for (const m of p.moves) game.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
      expect(p.moves.length % 2, p.id).toBe(0);
      if (p.themes.some((t) => /^mateIn|Mate$/.test(t))) expect(game.isCheckmate(), p.id).toBe(true);
      expect(THEMES).toContain(mainTheme(p));
      if (p.unit) expect(PATH.find((u) => u.id === p.unit).side, p.id).toBe(solver(p));
    }
  });
});

describe('the choice', () => {
  it('fits your rating, takes half from your openings and mixes the ideas', () => {
    const set = pickPuzzles(all, newState(), { n: 8, units: ['italian', 'italianblack'], now: NOW });
    expect(set.length).toBe(8);
    expect(new Set(set).size).toBe(8);
    expect(set.filter((p) => ['italian', 'italianblack'].includes(p.unit)).length).toBeGreaterThanOrEqual(4);
    for (const p of set) expect(Math.abs(p.rating - (START_RATING - 150))).toBeLessThan(260);
    const strong = pickPuzzles(all, { ...newState(), rating: 1500 }, { n: 8, now: NOW });
    expect(Math.min(...strong.map((p) => p.rating))).toBeGreaterThan(1100);
  });

  it('keeps to one opening or idea, and never repeats what you solved', () => {
    let state = newState();
    const seen = new Set();
    for (let i = 0; i < 6; i++) {
      for (const p of pickPuzzles(all, state, { n: 8, only: { theme: 'fork' }, now: NOW })) {
        expect(p.themes).toContain('fork');
        expect(seen.has(p.id)).toBe(false);
        seen.add(p.id);
        state = afterPuzzle(state, p, true, NOW);
      }
    }
    for (const p of pickPuzzles(all, newState(), { n: 5, only: { unit: 'french' }, now: NOW })) expect(p.unit).toBe('french');
  });

  it('brings missed puzzles back first, but leaves room for new ones', () => {
    let state = newState();
    for (const p of all.slice(0, 10)) state = afterPuzzle(state, p, false, Date.now());
    const later = Date.now() + DAY;
    expect(dueCards(state, later).length).toBe(10);
    const set = pickPuzzles(all, state, { n: 8, now: later, random: even });
    expect(set.slice(0, 4).every((p) => p.id in state.cards)).toBe(true);
    expect(set.slice(4).some((p) => p.id in state.cards)).toBe(false);
  });

  it('runs out quietly', () => {
    expect(pickPuzzles(all.slice(0, 3), newState(), { n: 8 }).length).toBe(3);
  });
});

describe('your progress', () => {
  const p = all.find((x) => x.rating > 850 && x.rating < 950);

  it('moves the rating with the first answer only', () => {
    const up = afterPuzzle(newState(), p, true);
    const down = afterPuzzle(newState(), p, false);
    expect(up.rating).toBeGreaterThan(START_RATING);
    expect(down.rating).toBeLessThan(START_RATING);
    expect(afterPuzzle(down, p, true).rating).toBe(down.rating);
    expect(up.solved[p.id]).toBeTruthy();
    expect(up.cards).toEqual({});
  });

  it('keeps a missed puzzle until it is solved three times, each when it was due', () => {
    let state = afterPuzzle(newState(), p, false);
    for (let i = 0; i < 3; i++) {
      expect(p.id in state.cards).toBe(true);
      state = { ...state, cards: { [p.id]: { ...state.cards[p.id], due: Date.now() - 1 } } };
      state = afterPuzzle(state, p, true);
    }
    expect(p.id in state.cards).toBe(false);
    expect(p.id in state.solved).toBe(true);
    expect(state.count).toBe(1);
  });

  it('is joined from two devices', () => {
    const [x, y, z] = all;
    let base = afterPuzzle(newState(), x, false, NOW);
    const phone = afterPuzzle(base, y, true, NOW + 10);
    const laptop = afterPuzzle(base, z, true, NOW + 20);
    const merged = mergePuzzles(phone, laptop);
    expect(Object.keys(merged.solved).sort()).toEqual([y.id, z.id].sort());
    expect(Object.keys(merged.cards)).toEqual([x.id]);
    expect(merged.rating).toBe(laptop.rating);
    expect(mergePuzzles(undefined, phone)).toBe(phone);
    // Finished on one device, still on the list of the other.
    base = { ...base, cards: { [x.id]: { ...base.cards[x.id], lastReview: NOW } } };
    const done = { ...base, at: NOW + 50, cards: {}, solved: { [x.id]: NOW + 50 } };
    for (const m of [mergePuzzles(base, done), mergePuzzles(done, base)]) { expect(m.cards).toEqual({}); expect(m.solved).toEqual({ [x.id]: NOW + 50 }); }
  });
});
