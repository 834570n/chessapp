import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MILESTONES, freshCount, loadMilestones, markShown, mergeMilestones, milestoneState, withReached } from '../src/milestones.js';
import { newState } from '../src/puzzles.js';
import { newVision } from '../src/vision.js';
import { setSetting } from '../src/db.js';

globalThis.fetch = async () => ({ ok: true, json: async () => JSON.parse(readFileSync('public/data/course.json', 'utf8')) });
const none = () => ({ cards: [], games: [], bests: {}, puzzles: newState(), vision: newVision(), log: {}, reviewLog: {}, exams: {}, ladder: {}, lessons: {}, lines: 0 });
const of = (states, id) => states.find((s) => s.id === id);
const game = (type, ply = 10, flags = []) => ({ source: 'chesscom', deviation: { type, ply }, analysis: { version: 2, evals: Array(60).fill(0), flags } });

describe('milestones', () => {
  it('start at nothing, each with a goal', () => {
    const states = milestoneState(none());
    expect(states).toHaveLength(MILESTONES.length - 1); // not the one that is gone
    for (const s of states) { expect(s).toMatchObject({ reached: 0, fresh: 0 }); expect(s.goal).toBeTruthy(); }
  });

  it('count skill: moves that stick, and real games', () => {
    const cards = [...Array(12)].map(() => ({ seen: true, interval: 30 })).concat([...Array(50)].map(() => ({ seen: true, interval: 4 })));
    const games = [game('opponent'), game('complete'), game('me'), game('none'), game('opponent', 2), { ...game('opponent'), source: 'practice' }, game('me', 10, [{ severity: 'blunder' }])];
    const states = milestoneState({ ...none(), cards, games });
    expect(of(states, 'stuck')).toMatchObject({ value: 12, reached: 1, next: 40 });
    expect(of(states, 'theory')).toMatchObject({ value: 2, reached: 1, next: 5, part: 0.25 });
    expect(of(states, 'clean')).toMatchObject({ value: 5, reached: 2 });
  });

  it('count a puzzle rating only once it has settled', () => {
    expect(of(milestoneState({ ...none(), puzzles: { ...newState(), rating: 1200, count: 12 } }), 'puzzles').reached).toBe(0);
    expect(of(milestoneState({ ...none(), puzzles: { ...newState(), rating: 1200, count: 30 } }), 'puzzles').reached).toBe(2);
  });

  it('keep a mark once it is reached, and say what is new', async () => {
    await setSetting('bests', { run: 27 });
    expect(freshCount(await loadMilestones())).toBe(2);
    await markShown();
    expect(freshCount(await loadMilestones())).toBe(0);
    await setSetting('bests', { run: 0 });
    expect(of(await loadMilestones(), 'run')).toMatchObject({ reached: 2, of: 2, next: null, part: 1 });
    const saved = { run: { at: [1], seen: 1 } };
    expect(withReached(saved, milestoneState(none(), saved))).toBe(saved);
  });

  it('count work: puzzles, reviews, lines and days', () => {
    const log = { '2026-12-28': { puzzles: 60, vision: 1 }, '2026-12-30': { puzzles: 45 } };
    const states = milestoneState({ ...none(), log, reviewLog: { '2026-12-29': 520 }, lines: 26 });
    expect(of(states, 'solved')).toMatchObject({ value: 105, reached: 3, next: 250 });
    expect(of(states, 'reviews')).toMatchObject({ reached: 2, next: 1000 });
    expect(of(states, 'lines')).toMatchObject({ reached: 4, next: 50 });
    expect(of(states, 'days')).toMatchObject({ value: 3, reached: 1 });
    for (const n of [100, 1000, 10000]) expect(MILESTONES.find((m) => m.id === 'solved').marks).toContain(n);
    for (const n of [1000, 1500, 2000]) expect(MILESTONES.find((m) => m.id === 'beaten').marks).toContain(n);
  });

  it('count games against the computer, and feats', () => {
    const won = (extra) => ({ source: 'practice', ladder: 800, score: 1, plies: 60, pgn: '[White "You"]\n\n1. e4 e5 2. Qh5 Ke7 3. Qxe5# 1-0', ...extra });
    const at = (games) => milestoneState({ ...none(), games, ladder: { 1500: { won: 1, drawn: 0, lost: 2 }, 800: { won: 4, drawn: 0, lost: 0 } } });
    expect(of(at([]), 'beaten')).toMatchObject({ value: 1500, reached: 5 });
    expect(of(at([]), 'wins')).toMatchObject({ value: 5, reached: 2 });
    expect(of(at([won()]), 'smallmate').reached).toBe(0);
    expect(of(at([won({ pgn: '1. e4 e5 2. Nf7# 1-0' })]), 'smallmate').reached).toBe(1);
    expect(of(at([won({ pgn: '1. e4 e5 2. gxf7# 1-0' })]), 'smallmate').reached).toBe(1);
    expect(of(at([won({ plies: 39 })]), 'quick').reached).toBe(1);
    expect(of(at([won({ plies: 39, score: 0 })]), 'quick').reached).toBe(0);
    expect(of(at([won({ blind: true, peeks: 3 })]), 'blind').reached).toBe(1);
    const week = Object.fromEntries([28, 29, 30, 31].map((d) => [`2026-12-${d}`, 1]).concat([1, 2, 3].map((d) => [`2027-01-0${d}`, 1])));
    expect(of(milestoneState({ ...none(), reviewLog: week }), 'seven').reached).toBe(1);
    delete week['2026-12-31'];
    expect(of(milestoneState({ ...none(), reviewLog: week }), 'seven').reached).toBe(0);
  });

  it('merge between devices', () => {
    expect(mergeMilestones({ run: { at: [5, 9], seen: 1 } }, { run: { at: [3], seen: 0 }, race: { at: [2], seen: 1 } })).toEqual({ run: { at: [3, 9], seen: 1 }, race: { at: [2], seen: 1 } });
    expect(mergeMilestones(undefined, {})).toEqual({});
  });
});
