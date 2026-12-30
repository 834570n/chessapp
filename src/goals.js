// The three goals of a week, and what is counted for them. The same week has the same goals on every device,
// so nothing about them needs saving: whether they were reached is worked out from the logs.
import { weekStart } from './plan.js';

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
// One of each row a week, taking turns; `steps` are how much, taking turns too.
const POOL = [
  [
    { id: 'reviews', sign: 'reviews', steps: [60, 90, 120], text: (n) => `Play ${n} moves from memory` },
    { id: 'lines', sign: 'line', steps: [3, 4, 5], text: (n) => `Learn ${n} new lines` },
  ],
  [
    { id: 'puzzles', sign: 'puzzles', steps: [30, 40, 50], text: (n) => `Work through ${n} puzzles` },
    { id: 'days', sign: 'month', steps: [4, 5, 5], text: (n) => `Train on ${n} days` },
  ],
  [
    { id: 'ladder', sign: 'ladder', steps: [2, 3, 3], text: (n) => `Play ${n} games on the ladder` },
    { id: 'vision', sign: 'vision', steps: [3, 4, 4], text: (n) => `Finish ${n} visualization sets` },
    { id: 'won', sign: 'games', steps: [1, 1, 2], text: (n) => `Beat the computer ${n === 1 ? 'once' : 'twice'}` },
    { id: 'challenges', sign: 'race', steps: [3, 4, 5], text: (n) => `Play ${count(n, 'challenge')}` },
  ],
];
const FIRST = new Date(2026, 11, 28); // a Monday; weeks are counted from here
const weekNumber = (start) => Math.round((start - FIRST.getTime()) / (7 * 864e5)); // rounded: summer time

export function goalsOf(start) {
  const n = Math.max(0, weekNumber(start));
  return POOL.map((row, i) => { const g = row[(n + i) % row.length]; const target = g.steps[Math.floor(n / row.length) % g.steps.length]; return { id: g.id, sign: g.sign, target, text: g.text(target) }; });
}

// The logs week by week: {[Monday]: {reviews, lines, puzzles, days, …}}.
export function weekCounts({ log, reviewLog }) {
  const weeks = {};
  for (const day of new Set([...Object.keys(log), ...Object.keys(reviewLog)])) {
    const w = weeks[weekStart(new Date(`${day}T12:00`).getTime())] ||= { days: 0, reviews: 0 };
    w.days++;
    w.reviews += reviewLog[day] || 0;
    for (const [kind, n] of Object.entries(log[day] || {})) w[kind] = (w[kind] || 0) + n;
  }
  return weeks;
}
// A week's goals with how far you are: [{…goal, have, done}]. Goals began with the week of FIRST.
export const goalState = (start, counts = {}) => (start < FIRST.getTime() ? [] : goalsOf(start).map((g) => ({ ...g, have: Math.min(g.target, counts[g.id] || 0), done: (counts[g.id] || 0) >= g.target })));
export const fullWeeks = (data) => Object.entries(weekCounts(data)).filter(([start, counts]) => { const goals = goalState(Number(start), counts); return goals.length && goals.every((g) => g.done); }).length;
