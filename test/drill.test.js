import { describe, it, expect } from 'vitest';
import { putChapter, allSrs } from '../src/db.js';
import {
  drillPositions, syncSrsFromChapters, nextInLine, chapterProgress, troubleSpots,
  logReview, streakDays, dayKey, noteMistake,
} from '../src/srs.js';

const chapter = (id, pgn, orientation = 'white') => ({ id, set: orientation, name: id, kind: 'repertoire', orientation, pgn, order: 0 });
const DAY = 86400e3;

describe('drillPositions line context', () => {
  it('records the moves that lead to each position', () => {
    const ps = drillPositions(chapter('a', '1. e4 e5 2. Nf3 Nc6 3. Bc4 *'));
    const nf3 = ps.find((p) => p.san === 'Nf3');
    expect(nf3.line.map((m) => m.san)).toEqual(['e4', 'e5']);
    expect(ps.find((p) => p.san === 'e4').line).toEqual([]);
  });

  it('links each position to my previous decision and the move I made there', () => {
    const ps = drillPositions(chapter('a', '1. e4 e5 2. Nf3 *'));
    const e4 = ps.find((p) => p.san === 'e4');
    const nf3 = ps.find((p) => p.san === 'Nf3');
    expect(nf3.parentKey).toBe(e4.key);
    expect(nf3.viaUci).toBe('e2e4');
    expect(e4.parentKey).toBeNull();
  });
});

describe('nextInLine', () => {
  it('continues with the most overdue position that follows my move', async () => {
    await putChapter(chapter('a', '1. e4 e5 (1... c5 2. Nf3) 2. Nf3 *'));
    await syncSrsFromChapters();
    const cards = await allSrs();
    const e4 = cards.find((c) => c.san === 'e4');
    const afterE5 = cards.find((c) => c.fen.includes('4p3/4P3') && c.san === 'Nf3');
    const afterC5 = cards.find((c) => c !== afterE5 && c.san === 'Nf3');
    afterE5.due = 5000; afterC5.due = 1000;
    const queue = [afterE5, afterC5];
    expect(nextInLine(queue, e4, 'e2e4')).toBe(afterC5);
    expect(nextInLine(queue, e4, 'd2d4')).toBeNull();
  });
});

describe('chapterProgress', () => {
  it('counts cards per chapter, shared cards in each', () => {
    const now = 10 * DAY;
    const cards = [
      { chapterIds: ['a'], seen: true, due: now - 1 },
      { chapterIds: ['a', 'b'], seen: true, due: now + DAY },
      { chapterIds: ['b'], seen: false, due: 0 },
    ];
    const p = chapterProgress(cards, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], now);
    expect(p).toEqual([
      { id: 'a', name: 'A', total: 2, learned: 2, due: 1, fresh: 0 },
      { id: 'b', name: 'B', total: 2, learned: 1, due: 0, fresh: 1 },
    ]);
  });
});

describe('troubleSpots', () => {
  it('ranks positions by how often they were missed', () => {
    const cards = [
      { key: 'a', lapses: 1, mistakes: [{ at: 5 }] },
      { key: 'b', lapses: 3, mistakes: [{ at: 1 }] },
      { key: 'c', lapses: 0 },
      { key: 'd', lapses: 1, mistakes: [{ at: 9 }] },
    ];
    expect(troubleSpots(cards).map((c) => c.key)).toEqual(['b', 'd', 'a']);
  });

  it('lets a position go once it was remembered three times in a row', () => {
    expect(troubleSpots([{ key: 'a', lapses: 4, reps: 3 }, { key: 'b', lapses: 1, reps: 2 }]).map((c) => c.key)).toEqual(['b']);
  });
});

describe('noteMistake', () => {
  it('remembers the last ten wrong moves', () => {
    let c = { mistakes: [] };
    for (let i = 0; i < 12; i++) c = noteMistake(c, `m${i}`, i);
    expect(c.mistakes).toHaveLength(10);
    expect(c.mistakes.at(-1)).toEqual({ at: 11, san: 'm11' });
  });
});

describe('review log and streak', () => {
  const day = (d, hour = 12) => new Date(2026, 11, d, hour).getTime();

  it('counts reviews per local day', () => {
    let log = {};
    log = logReview(log, day(1));
    log = logReview(log, day(1, 20));
    log = logReview(log, day(2));
    expect(log).toEqual({ '2026-12-01': 2, '2026-12-02': 1 });
  });

  it('counts consecutive days ending today', () => {
    const log = { '2026-11-29': 3, '2026-11-30': 1, '2026-12-01': 5 };
    expect(streakDays(log, day(1))).toBe(3);
  });

  it('keeps yesterday’s streak alive until today is over', () => {
    const log = { '2026-11-29': 3, '2026-11-30': 1 };
    expect(streakDays(log, day(1))).toBe(2);
  });

  it('forgives one day off in seven, without counting it', () => {
    const days = (list) => Object.fromEntries(list.map((d) => [dayKey(day(d)), 1]));
    expect(streakDays(days([10, 11, 13, 14]), day(14))).toBe(4);
    expect(streakDays(days([10, 11, 13]), day(14))).toBe(3); // today is not over
    expect(streakDays(days([8, 9, 11, 13, 14]), day(14))).toBe(3); // two days off within a week
    expect(streakDays(days([3, 4, 6, 7, 8, 9, 10, 11, 13, 14]), day(14))).toBe(10);
    expect(streakDays(days([10, 11, 14]), day(14))).toBe(1); // two days in a row
  });

  it('is zero after a missed day', () => {
    expect(streakDays({ '2026-11-28': 3 }, day(1))).toBe(0);
  });
});
