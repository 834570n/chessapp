// Experience (XP), ranks and your weeks. None of it is a running total that is saved: it is a list of dated
// records, {day, kind, n, xp}, worked out from the logs the app keeps. So work done before there were
// rewards counts, two devices never count a day twice, and a server could check any week by itself.
import { getSetting, setSetting } from './db.js';
import { dayKey } from './srs.js';
import { isReviewed, weekStart } from './plan.js';
import { fullWeeks, goalState, weekCounts } from './goals.js';
import { loadData, loadMilestones } from './milestones.js';

// For each one of a kind in the plan's log. A ladder game counts from its tenth move on.
export const WORTH = { reviews: 1, puzzles: 5, lines: 20, mistakes: 5, vision: 15, visionExtra: 10, challenges: 10, exams: 20, ladder: 20, won: 30 };
const LESSON = 30;
const GAME = 25; // a real game played and reviewed
const EXAM = [100, 200, 300]; // for passing each level
const GOAL = 40; // a goal of the week, and
const ALL_GOALS = 80; // all three on top
const MARK = 25; // the first mark of a milestone; the second gives twice as much, and so on

const dayTime = (day) => new Date(`${day}T12:00`).getTime();

// Pure. Every record. `week: false` marks what does not count for the score of a week: milestones, since the
// first look at them brings those of all the work before.
export function records(data, saved = {}) {
  const out = [];
  const add = (day, kind, n, xp, more = {}) => { if (n) out.push({ day, kind, n, xp, ...more }); };
  for (const [day, n] of Object.entries(data.reviewLog)) add(day, 'reviews', n, n * WORTH.reviews);
  for (const [day, kinds] of Object.entries(data.log)) for (const [kind, n] of Object.entries(kinds)) if (WORTH[kind]) add(day, kind, n, n * WORTH[kind]);
  for (const t of Object.values(data.lessons)) if (Number(t)) add(dayKey(Number(t)), 'lesson', 1, LESSON);
  for (const g of data.games) if (g.source !== 'practice' && isReviewed(g) && g.endTime) add(dayKey(g.endTime), 'game', 1, GAME);
  for (const e of Object.values(data.exams)) (e.passes || []).forEach((t, i) => add(dayKey(t), 'passed', 1, EXAM[i] || 0));
  for (const [elo, r] of Object.entries(data.ladder)) if (r.first) add(dayKey(r.first), 'rung', 1, Number(elo) / 10);
  for (const [start, counts] of Object.entries(weekCounts(data))) {
    const goals = goalState(Number(start), counts);
    const done = goals.filter((g) => g.done).length;
    // Dated by its Monday: the logs say in which week a goal was reached, not when.
    add(dayKey(Number(start)), 'goals', done, done * GOAL + (done && done === goals.length ? ALL_GOALS : 0));
  }
  for (const m of Object.values(saved)) m.at.forEach((t, i) => add(dayKey(t), 'milestone', 1, MARK * (i + 1), { week: false }));
  return out;
}
export const totalOf = (list) => Math.round(list.reduce((n, r) => n + r.xp, 0));

// ---- Ranks -------------------------------------------------------------------------------

// Levels take a little longer each time: 100 XP to the second, 200 more to the third. Five levels make a
// rank; the last rank goes on for ever.
const from = (level) => 50 * level * (level - 1);
export const RANKS = [['Pawn', 'pawn'], ['Knight', 'knight'], ['Bishop', 'bishop'], ['Rook', 'rook'], ['Queen', 'queen'], ['King', 'king']];
export const levelOf = (xp) => Math.floor((1 + Math.sqrt(1 + xp / 12.5)) / 2);
export function rankOf(level) {
  const i = Math.min(RANKS.length - 1, Math.floor((level - 1) / 5));
  return { name: `${RANKS[i][0]} ${level - 5 * i}`, piece: RANKS[i][1] };
}
// {xp, level, name, piece, part, left, next}: `left` XP to the `next` level's name.
export function rankState(xp) {
  const level = levelOf(xp);
  return { xp, level, ...rankOf(level), part: (xp - from(level)) / (from(level + 1) - from(level)), left: from(level + 1) - xp, next: rankOf(level + 1).name };
}

// ---- Your weeks --------------------------------------------------------------------------

// Pure. The weeks with training, best first: [{start, xp, now, place}]. This week is always there.
export function weekTable(list, now = Date.now()) {
  const weeks = new Map([[weekStart(now), 0]]);
  for (const r of list) if (r.week !== false) { const w = weekStart(dayTime(r.day)); weeks.set(w, (weeks.get(w) || 0) + r.xp); }
  return [...weeks].map(([start, xp]) => ({ start, xp: Math.round(xp), now: start === weekStart(now) }))
    .sort((a, b) => b.xp - a.xp || b.start - a.start).map((w, i) => ({ ...w, place: i + 1 }));
}

// ---- With the database -------------------------------------------------------------------

export async function loadRewards(have = {}, now = Date.now()) {
  const data = await loadData(have);
  const milestones = await loadMilestones(data);
  const list = records(data, await getSetting('milestones', {}));
  const start = weekStart(now);
  return { data, milestones, rank: rankState(totalOf(list)), weeks: weekTable(list, now), goals: goalState(start, weekCounts(data)[start]), fullWeeks: fullWeeks(data) };
}

// What came in since the last time this was asked on this device: {gained, rank, up, milestones}. `up`: a new level.
export async function newRewards() {
  const r = await loadRewards();
  const shown = await getSetting('xpShown', null);
  await setSetting('xpShown', r.rank.xp);
  return { ...r, gained: shown === null ? 0 : Math.max(0, r.rank.xp - shown), up: shown !== null && r.rank.level > levelOf(shown) };
}
