// The training plan: what to do today and this week, and the order in which lines are learned.
//
// Openings are learned in stages. A stage names openings and the groups of lines in them, so the
// first answers to everything you meet often come before the depths of any one opening. How often
// each opening comes up was counted in club games (README, "The training plan").
import { PATH } from './path.js';
import { dayKey } from './srs.js';
import { getSetting, setSetting } from './db.js';

const FIRST = ['Start here', 'Early attacks and tricks', 'Punish early mistakes', 'Tricks', 'When White does something else', 'Tricks and mistakes', 'Tricks and other systems'];

// steps: {unit, guide, groups, most}, in teaching order: the lines of an opening, or of one guide in it,
// that are in one of the groups. Without `groups`, all of them;
// with `most`, only that many, and the others wait for a later stage.
export const STAGES = [
  {
    id: 'weapons', name: 'Your weapons', about: 'The Italian as White with its gambits and traps, and how to meet it as Black.',
    steps: [
      { unit: 'italian', groups: ['Start here'] },
      { unit: 'italian', guide: 'friedliver', groups: ['Start here', 'The trap'], most: 5 },
      { unit: 'italian', guide: 'friedliver', groups: ['If Black avoids it'], most: 3 },
      { unit: 'italian', guide: 'evans', groups: ['Start here', 'Main lines', 'Traps and warnings'], most: 6 },
      { unit: 'italian', guide: 'dubov', groups: ['Start here', 'The trap'], most: 4 },
      { unit: 'italian', guide: 'dubov', groups: ['If Black avoids it'], most: 2 },
      { unit: 'italianblack', groups: ['Start here', 'Early attacks and tricks'] },
      { unit: 'italian', groups: ['Punish early mistakes'] },
    ],
  },
  {
    id: 'black', name: 'Ready as Black', about: 'One sound answer to each of White’s usual openings.',
    steps: [
      { unit: 'blackopen', groups: ['Start here'] },
      { unit: 'kid', groups: ['Start here'] },
      { unit: 'london', groups: ['Start here'] },
      { unit: 'scotch', groups: ['Start here'] },
      { unit: 'ruy', groups: ['Start here'] },
      { unit: 'blackother', groups: ['Start here'] },
    ],
  },
  {
    id: 'white', name: 'Ready as White', about: 'One sound answer to each reply to 1.e4.',
    steps: [
      { unit: 'scandinavian', groups: ['Start here'] },
      { unit: 'sicilian', groups: ['Start here'] },
      { unit: 'french', groups: ['Start here'] },
      { unit: 'carokann', groups: ['Start here'] },
      { unit: 'whiteopen', groups: ['Start here'] },
      { unit: 'whiteother', groups: ['Start here'] },
    ],
  },
  {
    id: 'punish', name: 'Punish mistakes', about: 'The tricks and early mistakes you will meet in every opening.',
    steps: PATH.map((u) => ({ unit: u.id, groups: FIRST })),
  },
  {
    id: 'deeper', name: 'Go deeper', about: 'The rest of your lines, opening by opening.',
    steps: PATH.map((u) => ({ unit: u.id })),
  },
];

// How much a training day holds. reviews: moves to review in one go; also how many may be due
// before new lines wait, because lines you forget are lines you learn twice. games: a week.
export const SIZES = [
  { id: 'short', name: '15 minutes', reviews: 10, puzzles: 5, games: 2 },
  { id: 'normal', name: '25 minutes', reviews: 18, puzzles: 8, games: 3 },
  { id: 'long', name: '40 minutes', reviews: 28, puzzles: 12, games: 4 },
];
export const sizeOf = (id) => SIZES.find((s) => s.id === id) || SIZES[1];

const known = (line) => line.own.every((o) => o.card?.seen);

// Pure. The lines of each stage in the order they are learned, each line in the first stage that
// names it: [{stage, lines, done}].
export function stageLines(lines) {
  const taken = new Set();
  return STAGES.map((stage) => {
    const own = [];
    for (const step of stage.steps) {
      let room = step.most || Infinity;
      for (const l of lines.get(step.unit) || []) {
        if (!room || taken.has(l) || (step.guide && l.guide !== step.guide && l.section !== step.guide) || (step.groups && !step.groups.includes(l.group))) continue;
        taken.add(l);
        room--;
        own.push(l);
      }
    }
    return { stage, lines: own, done: own.filter(known).length };
  });
}

// The next line of the plan: the first one not learned, leaving out paused openings.
export function planLine(lines, state = {}) {
  for (const s of stageLines(lines)) {
    const line = s.lines.find((l) => !known(l) && !state[l.unit]?.paused);
    if (line) return line;
  }
  return null;
}

// The stage you are in: the first with something left to learn.
export const currentStage = (stages) => stages.find((s) => s.done < s.lines.length) || stages.at(-1);

export function weekStart(now = Date.now()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
  return d.getTime();
}

const isReviewed = (g) => g.analysis?.version === 2;

// Pure. What to do about your games: {kind, played, target, game}. A finished game is reviewed
// first, then its mistakes are practised, then the next one is played.
export function gameStep({ games, mistakes, size, log = {}, now = Date.now() }) {
  const since = weekStart(now);
  const week = games.filter((g) => (g.endTime || 0) >= since);
  const recent = games.filter((g) => (g.endTime || 0) >= now - 7 * 864e5 && !isReviewed(g)).sort((a, b) => b.endTime - a.endTime);
  const base = { played: week.length, target: size.games, game: null };
  const today = log[dayKey(now)] || {};
  const reviewedNow = week.filter(isReviewed).length;
  if (recent.length && reviewedNow < size.games) return { ...base, kind: 'review', game: recent[0] };
  if (mistakes && !today.mistakes) return { ...base, kind: 'mistakes' };
  if (week.length < size.games) return { ...base, kind: 'play' };
  return { ...base, kind: 'done' };
}

// Pure. Today's steps in order: [{id, done}]. `plan` is what todayPlan gives, `reviewed` how many
// moves you played from memory today. A move missed earlier today is due again within minutes; it
// can wait for tomorrow's session.
export function daySteps({ plan, size, log = {}, reviewed = 0, lesson, lessonsDone = {}, now = Date.now() }) {
  const today = log[dayKey(now)] || {};
  const waiting = plan.reviews.some((r) => r.due.some((c) => dayKey(c.lastReview || 0) !== dayKey(now)));
  const lessonToday = Object.values(lessonsDone).some((t) => Number(t) && dayKey(Number(t)) === dayKey(now));
  return [
    { id: 'openings', done: (!waiting && !plan.line) || (!!today.held && reviewed >= size.reviews) },
    ...(lesson || lessonToday ? [{ id: 'lesson', done: lessonToday }] : []),
    { id: 'puzzles', done: (today.puzzles || 0) >= size.puzzles },
  ];
}

// Pure. Whether the training shows in your games: the latest games next to the ones before them.
// Each entry is {now, before, games} with null where there are too few games to say.
export function progressOf(games) {
  const real = games.filter((g) => g.source !== 'practice').sort((a, b) => (b.endTime || 0) - (a.endTime || 0));
  const split = (list, n, value) => {
    const mean = (part) => (part.length >= 5 ? part.reduce((s, g) => s + value(g), 0) / part.length : null);
    return { now: mean(list.slice(0, n)), before: mean(list.slice(n, 2 * n)), games: Math.min(n, list.length) };
  };
  const inBook = real.filter((g) => g.deviation && g.deviation.type !== 'none' && g.deviation.entered !== false);
  return {
    // The share of games in which you did not leave your lines before your opponent did.
    opening: split(inBook, 20, (g) => (g.deviation.type === 'me' ? 0 : 1)),
    blunders: split(real.filter(isReviewed), 10, (g) => g.analysis.flags.filter((f) => f.severity === 'blunder').length),
  };
}

// ---- With the database ------------------------------------------------------------------

export const loadSize = async () => sizeOf(await getSetting('planSize', 'normal'));

// What you did each day besides the moves in the review log: {[day]: {lines, puzzles, mistakes,
// held}}; `held` marks a day with too many reviews for a new line.
export async function logPlan(kind, now = Date.now()) {
  const log = await getSetting('planLog', {});
  const day = dayKey(now);
  await setSetting('planLog', { ...log, [day]: { ...log[day], [kind]: (log[day]?.[kind] || 0) + 1 } });
}

// The two devices' logs, day by day, the larger count of each kind.
export function mergeLogs(a = {}, b = {}) {
  const out = { ...b };
  for (const [day, kinds] of Object.entries(a)) {
    out[day] = { ...out[day] };
    for (const [k, n] of Object.entries(kinds)) out[day][k] = Math.max(n, out[day][k] || 0);
  }
  return out;
}

// The review log with the days on which you only solved puzzles or practised mistakes added, for
// counting days in a row.
export function activeDays(reviewLog, planLog) {
  const out = { ...reviewLog };
  for (const [day, kinds] of Object.entries(planLog)) out[day] = (out[day] || 0) + Object.values(kinds).reduce((n, x) => n + x, 0);
  return out;
}
