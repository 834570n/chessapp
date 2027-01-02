import { describe, it, expect } from 'vitest';
import { fits } from '../src/unfinished.js';
import { LineRun, learnStages, reviewStages } from '../src/lineRun.js';

// A line of `n` moves by White, of which the first `known` are learned already.
const own = (n, known = 0) => Array.from({ length: n }, (_, i) => ({ ply: 2 * i + 1, seen: i < known }));
const mine = (stage, how) => stage.moves.filter((m) => m.how === how).map((m) => m.ply);

// Plays a run; `miss` holds the plies got wrong the first time they are asked for in each stage.
function play(stages, miss = () => false) {
  const run = new LineRun(stages);
  const log = [];
  let stage = null;
  for (let step = run.next(); step; step = run.next()) {
    if (step.stage) { stage = step.stage; log.push(stage.kind); continue; }
    if (step.how === 'auto') continue;
    run.answered(step, !miss(step, stage));
    if (log.length > 100) throw new Error('the run never ends');
  }
  return { run, log };
}

describe('learning a line', () => {
  it('teaches a short line in one go, then asks for all of it', () => {
    const stages = learnStages(own(5));
    expect(stages.map((s) => s.kind)).toEqual(['learn', 'recall']);
    expect(mine(stages[0], 'learn')).toEqual([1, 3, 5, 7, 9]);
    expect(mine(stages[1], 'recall')).toEqual([1, 3, 5, 7, 9]);
    expect(stages[1]).toMatchObject({ start: 0 });
  });

  it('plays a long line back in handfuls of at most six', () => {
    const stages = learnStages(own(13));
    expect(stages.map((s) => s.kind)).toEqual(['learn', 'part', 'learn', 'part', 'learn', 'recall']);
    const taught = stages.map((s) => mine(s, 'learn'));
    expect(taught.flat()).toEqual(own(13).map((o) => o.ply));
    expect(Math.max(...taught.map((t) => t.length))).toBeLessThanOrEqual(6);
    expect(mine(stages[1], 'recall')).toEqual(taught[0]);
    expect(mine(stages.at(-1), 'recall')).toHaveLength(13);
  });

  it('teaches only the new moves of a line that shares its start with one you know', () => {
    const [learn, recall] = learnStages(own(8, 5));
    expect(mine(learn, 'learn')).toEqual([11, 13, 15]);
    expect(mine(learn, 'warm')).toEqual([7, 9]);
    expect(mine(recall, 'recall')).toHaveLength(8);
  });

  it('starts every stage where the board can go on from', () => {
    for (const n of [4, 7, 13, 16]) {
      for (const s of learnStages(own(n))) expect(s.moves[0].ply).toBe(s.start + 1);
    }
  });

  it('brings back what you missed from memory until you play it', () => {
    let left = 2;
    const { run, log } = play(learnStages(own(5)), (step, s) => step.ply === 7 && s.kind !== 'learn' && left-- > 0);
    expect(log).toEqual(['learn', 'recall', 'repair', 'repair']);
    expect(run).toMatchObject({ right: 4, asked: 5, progress: 1 });
  });
});

describe('reviewing a line', () => {
  it('stops after the last move that is due and plays out what needs no answer', () => {
    const [stage] = reviewStages(own(8), { until: 9, skip: new Set([1, 3]) });
    expect(mine(stage, 'review')).toEqual([5, 7, 9]);
    expect(stage.moves.at(-1).ply).toBe(9);
    const { run } = play([stage], (step) => step.how === 'review' && step.ply === 5);
    expect(run).toMatchObject({ right: 2, asked: 3 });
  });
});

describe('playing on', () => {
  it('knows whether the next move follows from the position on the board', () => {
    const run = new LineRun(learnStages(own(2)));
    run.next(); // the lesson
    expect(run.goesOn(0)).toBe(true);
    for (const ply of [1, 2, 3]) { expect(run.next().ply).toBe(ply); expect(run.goesOn(ply)).toBe(ply < 3); } // then it starts again
  });

  it('does not follow on between the moves you missed', () => {
    const run = new LineRun(reviewStages(own(3)));
    for (let step = run.next(); step && step.stage?.kind !== 'repair'; step = run.next()) if (step.how === 'review') run.answered(step, false);
    expect(run.next()).toEqual({ ply: 1, how: 'repair' });
    expect(run.goesOn(1)).toBe(false);
  });
});

describe('a run that was left in the middle', () => {
  it('goes on from any answer exactly as it would have', () => {
    const whole = (cut) => {
      let run = new LineRun(learnStages(own(9)));
      const asked = [];
      for (let step = run.next(); step; step = run.next()) {
        if (step.stage || step.how === 'auto') continue;
        asked.push(`${step.how} ${step.ply}`);
        run.answered(step, step.ply !== 5 || step.how === 'repair'); // one is missed, so that it comes back at the end
        if (asked.length === cut) run = LineRun.from(JSON.parse(JSON.stringify(run.save())));
        if (asked.length > 100) throw new Error('the run never ends');
      }
      return [asked, run.right, run.asked, run.progress];
    };
    const expected = whole(0);
    for (let cut = 1; cut <= expected[0].length; cut++) expect(whole(cut)).toEqual(expected);
  });

  it('is forgotten after a week, and when the line was changed', () => {
    const line = { id: 'a', sans: ['e4', 'e5'] };
    const saved = { id: 'a', sans: 'e4 e5', time: 1e12 };
    expect(fits(saved, line, 1e12 + 6 * 864e5)).toBe(true);
    expect(fits(saved, line, 1e12 + 8 * 864e5)).toBe(false);
    expect(fits(saved, { ...line, sans: ['e4', 'c5'] }, 1e12)).toBe(false);
    expect(fits(saved, undefined, 1e12)).toBe(false);
    expect(fits(null, line, 1e12)).toBe(false);
  });
});
