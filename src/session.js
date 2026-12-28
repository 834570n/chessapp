// The order of a drill over single positions: a missed position comes back before the session
// ends, until it is answered correctly.
import { nextInLine } from './srs.js';

const GAP = 3; // how many other positions come before a missed one is asked again

export class DrillSession {
  constructor(cards) {
    this.queue = cards.map((card) => ({ card, again: false }));
    this.total = cards.length;
    this.passed = 0; // positions finished
    this.right = 0; // answered correctly at the first test
    this.chained = 0;
  }

  // The first step, or the one after `step` was answered with `uci`: {card, again, continued}, or
  // null at the end. The line carries on if it can.
  next(step = null, uci = null) {
    const card = step && uci ? nextInLine(this.queue.map((s) => s.card), step.card, uci) : null;
    if (card) {
      this.chained++;
      return { ...this.queue.splice(this.queue.findIndex((s) => s.card === card), 1)[0], continued: true };
    }
    return this.queue.length ? { ...this.queue.shift(), continued: false } : null;
  }

  // A question was finished. A miss comes back; `card` is the card as saved after grading.
  tested(step, correct, card = step.card) {
    if (!correct) { this.queue.splice(Math.min(GAP, this.queue.length), 0, { card, again: true }); return; }
    this.passed++;
    if (!step.again) this.right++;
  }
}
