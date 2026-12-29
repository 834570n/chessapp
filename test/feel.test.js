// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { Run, moveKind, note, scoreRing, setSound, sound, soundOn, weekStrip } from '../src/feel.js';

describe('a run of right answers', () => {
  it('counts up, remembers the best, and starts over after a miss', () => {
    const run = new Run();
    for (let i = 0; i < 4; i++) run.right();
    expect(run.badge().textContent).toBe('4 in a row');
    run.miss();
    expect(run.badge()).toBe('');
    run.right();
    expect([run.now, run.best]).toEqual([1, 4]);
  });

  it('climbs in pitch and stops at the top', () => {
    const notes = Array.from({ length: 11 }, (_, i) => note(i));
    expect([...notes].sort((a, b) => a - b)).toEqual(notes);
    expect(note(50)).toBe(notes.at(-1));
  });
});

describe('sound', () => {
  beforeEach(() => localStorage.clear());

  it('is on until it is turned off, and does nothing where a browser has none', () => {
    expect(soundOn()).toBe(true);
    expect(() => sound('right', 3)).not.toThrow();
    setSound(false);
    expect(soundOn()).toBe(false);
  });

  it('tells moves apart', () => {
    expect(['e4', 'Nxe5', 'O-O', 'Qxf7#'].map(moveKind)).toEqual(['move', 'capture', 'castle', 'check']);
  });
});

it('shows this week from Monday to Sunday', () => {
  const tuesday = new Date(2026, 11, 29, 12).getTime();
  const week = weekStrip({ '2026-12-28': 3, '2026-12-27': 5 }, tuesday);
  expect(week.textContent).toBe('MTWTFSS');
  expect([...week.children].map((d) => d.className.trim())).toEqual(['on', 'now', '', '', '', '', '']);
  expect(week.getAttribute('aria-label')).toBe('Days trained this week: Monday');
});

it('gives a tick for a perfect score and a share for the rest', () => {
  expect(scoreRing(9, 9).textContent).toBe('✓');
  expect(scoreRing(8, 9).textContent).toBe('89%');
});
