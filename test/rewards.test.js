import { describe, expect, it } from 'vitest';
import { goalState, goalsOf, weekCounts } from '../src/goals.js';
import { levelOf, rankState, records, totalOf, weekTable } from '../src/rewards.js';
import { unlockState } from '../src/unlocks.js';
import { weekStart } from '../src/plan.js';

const none = { log: {}, reviewLog: {}, lessons: {}, games: [], exams: {}, ladder: {} };
const at = (day) => new Date(`${day}T12:00`).getTime();
const monday = weekStart(at('2026-12-30'));

describe('experience', () => {
  it('is a list of dated records, worked out the same way every time', () => {
    const data = { ...none, reviewLog: { '2026-12-29': 18 }, log: { '2026-12-29': { puzzles: 8, lines: 1, held: 1 } }, lessons: { a: at('2026-12-29') }, exams: { kid: { passes: [at('2026-12-01'), at('2026-12-09')] } }, ladder: { 800: { won: 3, drawn: 0, lost: 0, first: at('2026-12-30') } } };
    const list = records(data);
    expect(list).toContainEqual({ day: '2026-12-29', kind: 'puzzles', n: 8, xp: 40 });
    expect(list).toContainEqual({ day: '2026-12-30', kind: 'rung', n: 1, xp: 80 });
    expect(list.some((r) => r.kind === 'held')).toBe(false);
    expect(totalOf(list)).toBe(18 + 40 + 20 + 30 + 100 + 200 + 80);
    expect(records(data)).toEqual(list);
  });

  it('makes levels and ranks', () => {
    expect([0, 99, 100, 299, 300, 600].map(levelOf)).toEqual([1, 1, 2, 2, 3, 4]);
    expect(rankState(0)).toMatchObject({ name: 'Pawn 1', piece: 'pawn', part: 0, left: 100, next: 'Pawn 2' });
    expect(rankState(1500)).toMatchObject({ name: 'Knight 1', next: 'Knight 2' });
    expect(rankState(1e6).name).toMatch(/^King \d+$/);
  });

  it('puts your weeks in order, without the milestones of earlier work', () => {
    const list = records({ ...none, reviewLog: { '2026-12-15': 50, '2026-12-22': 90, '2026-12-30': 55 } }, { solved: { at: [at('2026-12-30')], seen: 0 } });
    const table = weekTable(list, at('2026-12-30'));
    expect(table.map((w) => [w.place, w.xp, w.now])).toEqual([[1, 90, false], [2, 55, true], [3, 50, false]]);
    expect(weekTable([], at('2026-12-30'))).toHaveLength(1);
  });
});

describe('goals of the week', () => {
  it('are three different ones, the same on every device, and change every week', () => {
    const all = Array.from({ length: 12 }, (_, i) => goalsOf(monday + i * 7 * 864e5));
    for (const goals of all) expect(new Set(goals.map((g) => g.id)).size).toBe(3);
    expect(all[0]).toEqual(goalsOf(monday));
    expect(all[1].map((g) => g.id)).not.toEqual(all[0].map((g) => g.id));
  });

  it('are counted from the logs and pay once', () => {
    const goals = goalsOf(monday);
    const data = { ...none, reviewLog: Object.fromEntries([28, 29, 30, 31].map((d) => [`2026-12-${d}`, 40])), log: { '2026-12-30': Object.fromEntries(goals.filter((g) => !['reviews', 'days'].includes(g.id)).map((g) => [g.id, g.target])), '2027-01-01': { puzzles: 1 } } };
    const state = goalState(monday, weekCounts(data)[monday]);
    expect(state.every((g) => g.done)).toBe(true);
    expect(records(data).filter((r) => r.kind === 'goals')).toEqual([{ day: '2026-12-28', kind: 'goals', n: 3, xp: 200 }]);
    expect(goalState(weekStart(at('2026-12-01')), {})).toEqual([]);
  });
});

it('things unlock with ranks, exams and wins', () => {
  const of = (xp, data = {}) => unlockState({ rank: rankState(xp), data: { ...none, ...data }, fullWeeks: 0 }).filter((u) => u.open).map((u) => u.id);
  expect(of(0)).toEqual([]);
  expect(of(300)).toEqual(['walnut', 'stone']);
  expect(of(0, { ladder: { 1500: { won: 1 } }, exams: { kid: { passes: [1] } } })).toEqual(['parchment', 'tournament', 'marble']);
});
