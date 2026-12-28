import { describe, it, expect } from 'vitest';
import { DrillSession } from '../src/session.js';

const card = (key, extra = {}) => ({ key, seen: true, parentKey: null, viaUci: null, due: 0, ...extra });
const show = (s) => s && `${s.card.key}${s.again ? ':again' : ''}`;

// Plays a whole session. `answers` maps a position to the results of its tests, in order.
function play(session, answers = {}) {
  const log = [];
  let step = session.next();
  while (step) {
    log.push(show(step));
    session.tested(step, (answers[step.card.key] || []).shift() ?? true);
    step = session.next(step, null);
    if (log.length > 100) throw new Error('the session never ends');
  }
  return log;
}

describe('DrillSession', () => {
  it('repeats a missed position a few steps later, until it is answered correctly', () => {
    const s = new DrillSession(['a', 'b', 'c', 'd', 'e'].map((k) => card(k)));
    expect(play(s, { a: [false, false, true] })).toEqual(['a', 'b', 'c', 'd', 'a:again', 'e', 'a:again']);
    expect(s).toMatchObject({ total: 5, passed: 5, right: 4 });
  });

  it('carries on along the line', () => {
    const s = new DrillSession([card('p1'), card('x'), card('p2', { parentKey: 'p1', viaUci: 'e2e4' })]);
    expect(s.next(s.next(), 'e2e4')).toMatchObject({ continued: true, card: { key: 'p2' } });
    expect(s.chained).toBe(1);
  });

  it('is empty without cards', () => {
    expect(new DrillSession([]).next()).toBeNull();
  });
});
