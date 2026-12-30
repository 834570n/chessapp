import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { MILESTONES, freshCount, loadMilestones, markShown, mergeMilestones, milestoneState, withReached } from '../src/milestones.js';
import { newState } from '../src/puzzles.js';
import { newVision } from '../src/vision.js';
import { setSetting } from '../src/db.js';

const none = () => ({ cards: [], games: [], bests: {}, puzzles: newState(), vision: newVision() });
const of = (states, id) => states.find((s) => s.id === id);
const game = (type, ply = 10, flags = []) => ({ source: 'chesscom', deviation: { type, ply }, analysis: { version: 2, evals: Array(60).fill(0), flags } });

describe('milestones', () => {
  it('start at nothing, each with a goal', () => {
    const states = milestoneState(none());
    expect(states).toHaveLength(MILESTONES.length);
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
    expect(of(await loadMilestones(), 'run')).toMatchObject({ reached: 2, next: 50, part: 0 });
    const saved = { run: { at: [1], seen: 1 } };
    expect(withReached(saved, milestoneState(none(), saved))).toBe(saved);
  });

  it('merge between devices', () => {
    expect(mergeMilestones({ run: { at: [5, 9], seen: 1 } }, { run: { at: [3], seen: 0 }, race: { at: [2], seen: 1 } })).toEqual({ run: { at: [3, 9], seen: 1 }, race: { at: [2], seen: 1 } });
    expect(mergeMilestones(undefined, {})).toEqual({});
  });
});
