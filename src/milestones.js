// Milestones: badges for the work you put in, for what you can do, and for games against the computer. Each is
// a number the app already keeps, with marks to reach. A mark once reached stays yours, also when the number
// drops again. (On screen they are called achievements.)
//
// The setting 'milestones' holds {[id]: {at: [time each mark was reached], seen: marks you have been shown}}.
import { getSetting, setSetting, allGames, allSrs } from './db.js';
import { isReviewed } from './plan.js';
import { dayKey } from './srs.js';
import { loadBests } from './challenge.js';
import { loadState as loadPuzzleState } from './puzzles.js';
import { loadVision, milestones as visionSteps } from './vision.js';
import { isLearned, loadLines } from './course.js';
import { loadExams } from './exams.js';
import { bestBeaten, ladderTotals, loadLadder } from './ladder.js';
import { fullWeeks } from './goals.js';

const STUCK = 21; // days until the next review
export const isStuck = (card) => card.seen && card.interval >= STUCK;

const real = (g) => g.source !== 'practice';
// Three moves of yours at least: an opponent who leaves on move one proves nothing.
const outlasted = (g) => real(g) && g.deviation && g.deviation.entered !== false && ['opponent', 'complete'].includes(g.deviation.type) && g.deviation.ply >= 6;
// Short games say little about not making mistakes.
const clean = (g) => real(g) && isReviewed(g) && (g.analysis.evals?.length || 0) > 40 && !g.analysis.flags.some((f) => f.severity === 'blunder');

const total = (log, kind) => Object.values(log).reduce((n, day) => n + (day[kind] || 0), 0);
const sum = (log) => Object.values(log).reduce((n, x) => n + x, 0);
const big = (n) => n.toLocaleString('en-US');
export const reviewed = (d) => sum(d.reviewLog);
// Puzzles solved again count too: the plan's log has every one since it began, the puzzle state the first meetings.
export const puzzlesDone = (d) => Math.max(total(d.log, 'puzzles'), d.puzzles.count || 0);
const daysTrained = (d) => new Set([...Object.keys(d.reviewLog), ...Object.keys(d.log)]).size;
const wins = (d) => d.games.filter((g) => g.ladder && g.score === 1);
// A whole week, Monday to Sunday, with training on every day.
function everyDay(d) {
  const days = new Set([...Object.keys(d.reviewLog), ...Object.keys(d.log)]);
  return [...days].some((day) => { const t = new Date(`${day}T12:00`); return t.getDay() === 1 && [1, 2, 3, 4, 5, 6].every((i) => days.has(dayKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() + i, 12).getTime()))); });
}
const feat = (id, sign, name, goal, done) => ({ id, group: 'feats', sign, name, marks: [1], value: (d) => (done(d) ? 1 : 0), goal: () => goal, about: goal });
const lastMove = (g) => g.pgn.replace(/\s*(1-0|0-1|1\/2-1\/2|\*)\s*$/, '').split(/\s+/).at(-1);

export const GROUPS = [
  { id: 'work', name: 'Work put in', about: 'Every puzzle, review and line counts.' },
  { id: 'computer', name: 'Against the computer', about: 'From games on the ladder.' },
  { id: 'skill', name: 'What you can do', about: 'From memory, and in real games.' },
  { id: 'feats', name: 'Feats', about: 'Once each, for something special.' },
];

// sign: a name in STEP_SIGNS. value: from what loadData gives. marks: in rising order.
// goal: what the next mark asks for.
export const MILESTONES = [
  { id: 'solved', group: 'work', sign: 'puzzles', name: 'Puzzles', marks: [10, 50, 100, 250, 500, 1000, 2500, 5000, 10000], value: puzzlesDone, goal: (n) => `Work through ${big(n)} puzzles` },
  { id: 'reviews', group: 'work', sign: 'reviews', name: 'Reviews', marks: [100, 500, 1000, 2500, 5000, 10000, 25000], value: reviewed, goal: (n) => `Play ${big(n)} moves from memory` },
  { id: 'lines', group: 'work', sign: 'line', name: 'Opening lines', marks: [1, 5, 10, 25, 50, 100, 200, 350, 500], value: (d) => d.lines, goal: (n) => (n === 1 ? 'Learn your first line' : `Learn ${n} lines`) },
  { id: 'days', group: 'work', sign: 'month', name: 'Days of training', marks: [3, 7, 14, 30, 60, 100, 200, 365], value: daysTrained, goal: (n) => `Train on ${n} days, in a row or not` },
  { id: 'weeks', group: 'work', sign: 'plan', name: 'Full weeks', marks: [1, 4, 10, 26, 52], value: (d) => fullWeeks(d), goal: (n) => (n === 1 ? 'Reach all three goals of a week' : `Reach all three goals in ${n} weeks`) },
  { id: 'sets', group: 'work', sign: 'vision', name: 'Visualization sets', marks: [5, 20, 50, 100, 250], value: (d) => total(d.log, 'vision') + total(d.log, 'visionExtra'), goal: (n) => `Finish ${n} sets` },
  { id: 'mistakes', group: 'work', sign: 'trouble', name: 'Mistakes put right', marks: [5, 25, 100, 250], value: (d) => total(d.log, 'mistakes'), goal: (n) => `Practise ${n} mistakes from your own games` },
  { id: 'studied', group: 'work', sign: 'report', name: 'Games reviewed', marks: [1, 10, 25, 50, 100, 250], value: (d) => d.games.filter(isReviewed).length, goal: (n) => (n === 1 ? 'Review a game' : `Review ${n} games`) },
  { id: 'beaten', group: 'computer', sign: 'ladder', name: 'Highest win', marks: [500, 800, 1000, 1200, 1500, 1800, 2000, 2300, 2500], value: (d) => bestBeaten(d.ladder), goal: (n) => `Beat the computer at ${n}` },
  { id: 'wins', group: 'computer', sign: 'games', name: 'Games won', marks: [1, 5, 10, 25, 50, 100, 250], value: (d) => ladderTotals(d.ladder).won, goal: (n) => (n === 1 ? 'Win a game on the ladder' : `Win ${n} games on the ladder`) },
  { id: 'stuck', sign: 'reviews', name: 'Moves that stick', marks: [10, 40, 100, 250, 500], value: (d) => d.cards.filter(isStuck).length, goal: (n) => `Know ${n} moves so well that their next review is three weeks away` },
  { id: 'run', gone: true, sign: 'line', name: 'Perfect run', marks: [10, 25, 50, 100, 200], value: (d) => d.bests.run || 0, goal: (n) => `Play ${n} moves without a mistake` },
  { id: 'race', sign: 'race', name: 'Beat the clock', marks: [15, 30, 45, 60], value: (d) => d.bests.race || 0, goal: (n) => `Find ${n} moves in time` },
  { id: 'theory', sign: 'games', name: 'Theory in real games', marks: [1, 5, 15, 40, 100], value: (d) => d.games.filter(outlasted).length, goal: (n) => (n === 1 ? 'Know your lines longer than your opponent does in a real game' : `Know your lines longer than your opponent does in ${n} real games`) },
  { id: 'clean', sign: 'report', name: 'Clean games', marks: [1, 5, 15, 40], value: (d) => d.games.filter(clean).length, goal: (n) => (n === 1 ? 'Review a real game and find no big mistake of yours' : `Play ${n} reviewed games without a big mistake`) },
  // The rating moves in big steps at first and means little before some thirty puzzles.
  { id: 'puzzles', sign: 'puzzles', name: 'Puzzle rating', marks: [1000, 1150, 1300, 1500, 1700], value: (d) => (d.puzzles.count >= 30 ? d.puzzles.rating : 0), from: 800, goal: (n) => `Reach a puzzle rating of ${n}, after at least 30 puzzles` },
  { id: 'exams', group: 'skill', sign: 'award', name: 'Exams passed', marks: [1, 3, 6, 12, 24, 42], value: (d) => Object.values(d.exams).reduce((n, e) => n + (e.passes?.length || 0), 0), goal: (n) => (n === 1 ? 'Pass an opening exam' : `Pass ${n} opening exams`) },
  { id: 'vision', sign: 'vision', name: 'Towards blindfold', marks: [1, 2, 3, 4, 5, 6], value: (d) => visionSteps(d.vision).filter((s) => s.done).length, goal: (n, d) => visionSteps(d.vision).find((s) => !s.done)?.name || '' },
  feat('quick', 'race', 'Quick finish', 'Beat the computer in 20 moves or fewer', (d) => wins(d).some((g) => g.plies <= 40)),
  feat('booked', 'lesson', 'Theory to victory', 'Know your lines longer than the computer does, then win', (d) => wins(d).some((g) => ['opponent', 'complete'].includes(g.deviation?.type) && g.deviation.ply >= 6)),
  feat('smallmate', 'games', 'Small piece, big ending', 'Give checkmate with a pawn or a knight', (d) => wins(d).some((g) => /^(N.*|[a-h][^=]*)#$/.test(lastMove(g)))),
  feat('blind', 'vision', 'Without looking', 'Beat the computer blindfold, with three peeks at most', (d) => wins(d).some((g) => g.blind && g.peeks <= 3)),
  feat('seven', 'month', 'Seven of seven', 'Train every day from Monday to Sunday', everyDay),
].map((m) => ({ group: 'skill', ...m }));

// Pure. Each milestone with where you are: {id, sign, name, value, reached, of, next, part, goal, fresh}.
// `reached` counts the marks, `next` is the one to go for (null at the end), `part` how far you are
// from the last mark to it; one that is `gone` can't be worked on any more and shows only what you earned. `fresh` how many were reached since you last looked.
export function milestoneState(data, saved = {}) {
  return MILESTONES.filter((m) => !m.gone || saved[m.id]?.at.length || m.value(data) >= m.marks[0]).map((m) => {
    const value = m.value(data);
    const reached = Math.max(m.marks.filter((n) => value >= n).length, saved[m.id]?.at.length || 0);
    const next = m.gone ? null : m.marks[reached] ?? null;
    const from = reached ? m.marks[reached - 1] : m.from || 0;
    return {
      id: m.id, group: m.group, sign: m.sign, name: m.name, value, reached, of: m.gone ? reached : m.marks.length, next,
      part: next === null ? 1 : Math.min(1, Math.max(0, (value - from) / (next - from))),
      goal: m.gone ? `Your best: ${big(value)} moves` : next === null ? m.about || 'Every step reached' : m.goal(next, data), fresh: reached - (saved[m.id]?.seen || 0),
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

// Everything rewards are worked out from. lines: how many you have learned. log: the plan's (plan.js, logPlan).
// `have`: what the caller has loaded already, {lines: the lines of each opening, games}, as these take the longest.
export async function loadData(have = {}) {
  const [cards, games, bests, puzzles, vision, lines, log, reviewLog, exams, ladder, lessons] = await Promise.all([allSrs(), have.games || allGames(), loadBests(), loadPuzzleState(), loadVision(), have.lines || loadLines().then((l) => l.lines),
    getSetting('planLog', {}), getSetting('reviewLog', {}), loadExams(), loadLadder(), getSetting('lessonsDone', {})]);
  return { cards, games, bests, puzzles, vision, log, reviewLog, exams, ladder, lessons, lines: [...lines.values()].flat().filter(isLearned).length };
}

// Works the milestones out and saves the marks reached since last time.
export async function loadMilestones(data = null) {
  const saved = await getSetting('milestones', {});
  const states = milestoneState(data || await loadData(), saved);
  const next = withReached(saved, states);
  if (next !== saved) await setSetting('milestones', next);
  return states;
}
export const freshCount = (states) => states.reduce((n, s) => n + s.fresh, 0);
export async function markShown() {
  const saved = await getSetting('milestones', {});
  await setSetting('milestones', Object.fromEntries(Object.entries(saved).map(([id, m]) => [id, { ...m, seen: m.at.length }])));
}
