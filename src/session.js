// The order of a drill session. New positions are taught first and tested a few steps later;
// a missed position comes back before the session ends, until it is answered correctly.
import { nextInLine } from './srs.js';

const GAP = 3; // how many other steps come between teaching or missing a position and testing it

export class DrillSession {
  constructor(cards, { flow = true } = {}) {
    this.flow = flow;
    this.queue = cards.map((card) => ({ card, mode: card.seen ? 'test' : 'learn', again: false }));
    this.total = cards.length;
    this.passed = 0; // positions finished
    this.right = 0; // answered correctly at the first test
    this.chained = 0;
  }

  // The first step, or the one after `step` was answered with `uci`: {card, mode, again,
  // continued}, or null at the end. With `flow`, the line carries on if it can.
  next(step = null, uci = null) {
    let i = 0;
    if (this.flow && step && uci) {
      // Prefer the same kind of step, so a lesson runs on as a lesson.
      for (const same of [true, false]) {
        const pool = this.queue.filter((s) => (s.mode === step.mode) === same);
        const card = nextInLine(pool.map((s) => s.card), step.card, uci);
        if (card) { i = this.queue.findIndex((s) => s.card === card); this.chained++; return { ...this.queue.splice(i, 1)[0], continued: true }; }
      }
    }
    return this.queue.length ? { ...this.queue.shift(), continued: false } : null;
  }

  // A new position was shown: test it soon.
  taught(step) { this.requeue(step.card, false); }

  // Test a new position straight away, because the player already knows it.
  skipLesson(step) { return { ...step, mode: 'test' }; }

  // A test was finished. A miss comes back; `card` is the card as saved after grading.
  tested(step, correct, card = step.card) {
    if (!correct) { this.requeue(card, true); return; }
    this.passed++;
    if (!step.again) this.right++;
  }

  requeue(card, again) {
    this.queue.splice(Math.min(GAP, this.queue.length), 0, { card, mode: 'test', again });
  }
}
