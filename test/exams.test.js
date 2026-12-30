import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { LEVELS, allowed, examLines, examPassed, examStatus, examTried, inDays, loadExams, mergeExams, passed, questions } from '../src/exams.js';

const DAY = 864e5;
const NOW = new Date(2026, 11, 30, 12).getTime();
let id = 0;
// A line with `n` moves of its own, after the shared ones.
const line = (n = 4, seen = true, shared = ['sharedA1', 'sharedB1']) => ({ id: `l${++id}`, own: [...shared, ...Array.from({ length: n }, () => `p${String(++id).padStart(7, '0')}`)].map((k, i) => ({ at: 2 * i, key: `${k}e2e4`, card: { seen } })) });
const lines = (known, unknown = 0) => [...Array.from({ length: known }, () => line()), ...Array.from({ length: unknown }, () => line(4, false))];
const at = (n, list, record, now = NOW) => expect(examStatus(list, record, now)).toMatchObject(n);

describe('opening exams', () => {
  it('open once you know enough lines, or all of a small opening', () => {
    at({ kind: 'locked', known: 2, need: 3, level: 0 }, lines(2, 5));
    at({ kind: 'ready', known: 3, need: 3 }, lines(3, 5));
    at({ kind: 'ready', need: 2 }, lines(2));
    at({ kind: 'locked' }, []);
  });

  it('come back after a week and after a month, with more lines', () => {
    const pass = { passes: [NOW] };
    at({ kind: 'waiting', level: 1, need: 5, opens: new Date(2027, 0, 6).getTime() }, lines(9), pass);
    at({ kind: 'ready' }, lines(9), pass, NOW + 7 * DAY);
    at({ kind: 'locked', known: 4, need: 5 }, lines(4, 3), pass, NOW + 7 * DAY);
    at({ kind: 'waiting', level: 2 }, lines(9), { passes: [NOW - 40 * DAY, NOW] }, NOW + 29 * DAY);
    at({ kind: 'ready', need: 8 }, lines(9), { passes: [NOW - 40 * DAY, NOW] }, NOW + 30 * DAY);
    at({ kind: 'done', level: 3, next: null }, lines(9), { passes: [1, 2, 3] });
  });

  it('allow one try a day', () => {
    at({ kind: 'waiting', opens: new Date(2026, 11, 31).getTime() }, lines(3), { passes: [], tried: NOW });
    at({ kind: 'ready' }, lines(3), { passes: [], tried: NOW - DAY });
  });

  it('allow one miss in ten moves', () => {
    expect([9, 10, 19, 31].map(allowed)).toEqual([0, 1, 1, 3]);
    expect(passed(1, 18)).toBe(true);
    expect(passed(2, 18)).toBe(false);
    expect(passed(0, 0)).toBe(false);
  });

  it('ask only lines you know, each once, and every position once', () => {
    const list = lines(6, 4);
    const picked = examLines(list, 5);
    expect(new Set(picked).size).toBe(5);
    expect(picked.every((l) => l.own[0].card.seen)).toBe(true);
    expect(questions(picked)).toBe(2 + 5 * 4);
    expect(examLines(list, 20)).toHaveLength(6);
  });

  it('are saved, and merged between devices', async () => {
    await examTried('kid', 5);
    await examPassed('kid', 6);
    expect(await loadExams()).toEqual({ kid: { passes: [6], tried: 5 } });
    expect(mergeExams({ kid: { passes: [6], tried: 5 } }, { kid: { passes: [], tried: 9 }, ruy: { passes: [1] } })).toEqual({ kid: { passes: [6], tried: 9 }, ruy: { passes: [1] } });
    expect(mergeExams({ kid: { passes: [6] } }, { kid: { passes: [4] } })).toEqual({ kid: { passes: [4] } });
    expect(mergeExams(undefined, { kid: { passes: [4] } })).toEqual({ kid: { passes: [4] } });
  });

  it('say when they open', () => {
    expect(inDays(NOW, NOW)).toBe('today');
    expect(inDays(new Date(2026, 11, 31).getTime(), NOW)).toBe('tomorrow');
    expect(inDays(new Date(2027, 0, 6).getTime(), NOW)).toBe('in 7 days');
    expect(LEVELS.map((l) => l.wait)).toEqual([0, 7, 30]);
  });
});
