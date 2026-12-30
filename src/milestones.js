// Milestones: badges for what you can do, never for time spent. Each is a number the app already keeps,
// with a few marks to reach. A mark once reached stays yours, also when the number drops again.
//
// The setting 'milestones' holds {[id]: {at: [time each mark was reached], seen: marks you have been shown}}.
import { getSetting, setSetting, allGames, allSrs } from './db.js';
import { isReviewed } from './plan.js';
import { loadBests } from './challenge.js';
import { loadState as loadPuzzleState } from './puzzles.js';
import { loadVision, milestones as visionSteps } from './vision.js';

const STUCK = 21; // days until the next review
export const isStuck = (card) => card.seen && card.interval >= STUCK;

const real = (g) => g.source !== 'practice';
// Three moves of yours at least: an opponent who leaves on move one proves nothing.
const outlasted = (g) => real(g) && g.deviation && g.deviation.entered !== false && ['opponent', 'complete'].includes(g.deviation.type) && g.deviation.ply >= 6;
// Short games say little about not making mistakes.
const clean = (g) => real(g) && isReviewed(g) && (g.analysis.evals?.length || 0) > 40 && !g.analysis.flags.some((f) => f.severity === 'blunder');

// sign: a name in STEP_SIGNS. value: from {cards, games, bests, puzzles, vision}. marks: in rising order.
// goal: what the next mark asks for.
export const MILESTONES = [
  { id: 'stuck', sign: 'reviews', name: 'Moves that stick', marks: [10, 40, 100, 250, 500], value: (d) => d.cards.filter(isStuck).length, goal: (n) => `Know ${n} moves so well that their next review is three weeks away` },
  { id: 'run', sign: 'line', name: 'Perfect run', marks: [10, 25, 50, 100, 200], value: (d) => d.bests.run || 0, goal: (n) => `Play ${n} moves without a mistake` },
  { id: 'race', sign: 'race', name: 'Beat the clock', marks: [15, 30, 45, 60], value: (d) => d.bests.race || 0, goal: (n) => `Find ${n} moves in time` },
  { id: 'theory', sign: 'games', name: 'Theory in real games', marks: [1, 5, 15, 40, 100], value: (d) => d.games.filter(outlasted).length, goal: (n) => (n === 1 ? 'Know your lines longer than your opponent does in a real game' : `Know your lines longer than your opponent does in ${n} real games`) },
  { id: 'clean', sign: 'report', name: 'Clean games', marks: [1, 5, 15, 40], value: (d) => d.games.filter(clean).length, goal: (n) => (n === 1 ? 'Review a real game and find no big mistake of yours' : `Play ${n} reviewed games without a big mistake`) },
  // The rating moves in big steps at first and means little before some thirty puzzles.
  { id: 'puzzles', sign: 'puzzles', name: 'Puzzle rating', marks: [1000, 1150, 1300, 1500, 1700], value: (d) => (d.puzzles.count >= 30 ? d.puzzles.rating : 0), from: 800, goal: (n) => `Reach a puzzle rating of ${n}, after at least 30 puzzles` },
  { id: 'vision', sign: 'vision', name: 'Towards blindfold', marks: [1, 2, 3, 4, 5, 6], value: (d) => visionSteps(d.vision).filter((s) => s.done).length, goal: (n, d) => visionSteps(d.vision).find((s) => !s.done)?.name || '' },
];

// Pure. Each milestone with where you are: {id, sign, name, value, reached, of, next, part, goal, fresh}.
// `reached` counts the marks, `next` is the one to go for (null at the end), `part` how far you are
// from the last mark to it, and `fresh` how many were reached since you last looked.
export function milestoneState(data, saved = {}) {
  return MILESTONES.map((m) => {
    const value = m.value(data);
    const reached = Math.max(m.marks.filter((n) => value >= n).length, saved[m.id]?.at.length || 0);
    const next = m.marks[reached] ?? null;
    const from = reached ? m.marks[reached - 1] : m.from || 0;
    return {
      id: m.id, sign: m.sign, name: m.name, value, reached, of: m.marks.length, next,
      part: next === null ? 1 : Math.min(1, Math.max(0, (value - from) / (next - from))),
      goal: next === null ? 'Every step reached' : m.goal(next, data), fresh: reached - (saved[m.id]?.seen || 0),
    };
  });
}

// Pure. What is saved, with the marks reached now added; the same object if there are none.
export function withReached(saved, states, now = Date.now()) {
  const out = { ...saved };
  let changed = false;
  for (const s of states) {
    const had = saved[s.id]?.at || [];
    if (s.reached <= had.length) continue;
    out[s.id] = { seen: 0, ...saved[s.id], at: [...had, ...Array(s.reached - had.length).fill(now)] };
    changed = true;
  }
  return changed ? out : saved;
}

export function mergeMilestones(a = {}, b = {}) {
  const out = {};
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const [p, q] = [a[id]?.at || [], b[id]?.at || []];
    const at = Array.from({ length: Math.max(p.length, q.length) }, (_, i) => Math.min(p[i] ?? Infinity, q[i] ?? Infinity));
    out[id] = { at, seen: Math.max(a[id]?.seen || 0, b[id]?.seen || 0) };
  }
  return out;
}

// ---- With the database ------------------------------------------------------------------

// Works the milestones out and saves the marks reached since last time.
export async function loadMilestones() {
  const [cards, games, bests, puzzles, vision, saved] = await Promise.all([allSrs(), allGames(), loadBests(), loadPuzzleState(), loadVision(), getSetting('milestones', {})]);
  const states = milestoneState({ cards, games, bests, puzzles, vision }, saved);
  const next = withReached(saved, states);
  if (next !== saved) await setSetting('milestones', next);
  return states;
}
export const freshCount = (states) => states.reduce((n, s) => n + s.fresh, 0);
export async function markShown() {
  const saved = await getSetting('milestones', {});
  await setSetting('milestones', Object.fromEntries(Object.entries(saved).map(([id, m]) => [id, { ...m, seen: m.at.length }])));
}
