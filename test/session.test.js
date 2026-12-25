import { describe, it, expect } from 'vitest';
import { DrillSession } from '../src/session.js';

const card = (key, extra = {}) => ({ key, seen: true, parentKey: null, viaUci: null, due: 0, ...extra });
const show = (s) => s && `${s.mode}:${s.card.key}${s.again ? ':again' : ''}`;

// Plays a whole session. `answers` maps a position to the results of its tests, in order.
function play(session, answers = {}) {
  const log = [];
  let step = session.next();
  while (step) {
    log.push(show(step));
    if (step.mode === 'learn') session.taught(step);
    else {
      const correct = (answers[step.card.key] || []).shift() ?? true;
      session.tested(step, correct, { ...step.card, seen: true });
    }
    step = session.next(step, null);
    if (log.length > 100) throw new Error('the session never ends');
  }
  return log;
}

describe('DrillSession', () => {
  it('teaches a new position first and tests it a few steps later', () => {
    const s = new DrillSession([card('new', { seen: false }), card('a'), card('b'), card('c'), card('d')]);
    expect(play(s)).toEqual(['learn:new', 'test:a', 'test:b', 'test:c', 'test:new', 'test:d']);
    expect(s).toMatchObject({ total: 5, passed: 5, right: 5 });
  });

  it('repeats a missed position until it is answered correctly', () => {
    const s = new DrillSession([card('a'), card('b')]);
    expect(play(s, { a: [false, false, true] })).toEqual(['test:a', 'test:b', 'test:a:again', 'test:a:again']);
    expect(s).toMatchObject({ total: 2, passed: 2, right: 1 });
  });

  it('carries on along the line, as a lesson when it was a lesson', () => {
    const first = card('p1', { seen: false });
    const s = new DrillSession([first, card('x'), card('p2', { seen: false, parentKey: 'p1', viaUci: 'e2e4' })]);
    const step = s.next();
    s.taught(step);
    expect(s.next(step, 'e2e4')).toMatchObject({ mode: 'learn', continued: true, card: { key: 'p2' } });
    expect(s.chained).toBe(1);
  });

  it('ignores the line when flow is off', () => {
    const s = new DrillSession([card('p1'), card('x'), card('p2', { parentKey: 'p1', viaUci: 'e2e4' })], { flow: false });
    expect(show(s.next(s.next(), 'e2e4'))).toBe('test:x');
  });

  it('can test a new position at once', () => {
    const s = new DrillSession([card('new', { seen: false })]);
    const step = s.skipLesson(s.next());
    expect(step.mode).toBe('test');
    s.tested(step, true);
    expect(s.next(step)).toBeNull();
    expect(s.passed).toBe(1);
  });

  it('is empty without cards', () => {
    expect(new DrillSession([]).next()).toBeNull();
  });
});
