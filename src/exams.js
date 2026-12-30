// Opening exams: what an opening's badge is earned with. Lines you know, from memory, without hints,
// names or a second try. The badge has three levels, and time has to pass before each next one: a move
// found again after a week and after a month is one you will also find in a game. The rules, without
// the screen (views/exam.js); what they are based on is in the README.
//
// The setting 'exams' holds {[opening]: {passes: [time of each level], tried: time of the last try}}.
import { getSetting, setSetting } from './db.js';
import { isLearned } from './course.js';
import { dayKey } from './srs.js';

// lines: how many an exam asks for, or all of an opening with fewer; wait: days since the level before.
export const LEVELS = [
  { name: 'Passed', lines: 3, wait: 0 },
  { name: 'Held', lines: 5, wait: 7 },
  { name: 'Mastered', lines: 8, wait: 30 },
];
export const allowed = (asked) => Math.floor(asked / 10); // misses: one move in ten
const usable = (lines) => lines.filter((l) => l.own.length > 2);

// Midnight, `n` days after the day of `t`.
const dayAfter = (t, n) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime(); };

// Pure. Where you are with an opening: {level, next, kind, need, known, opens}. `level` counts the levels
// passed. kind: 'done' after the last one, 'locked' while you know fewer than the `need` lines the next
// exam asks for, 'waiting' until the time `opens`, else 'ready'.
export function examStatus(lines, record = {}, now = Date.now()) {
  const level = record.passes?.length || 0;
  const next = LEVELS[level] || null;
  const all = usable(lines);
  const known = all.filter(isLearned).length;
  const base = { level, next, known, need: next ? Math.min(next.lines, all.length) : 0, opens: null };
  if (!next) return { ...base, kind: 'done' };
  if (!all.length || known < base.need) return { ...base, kind: 'locked' };
  // One try a day: right after a miss you would only be repeating what you have just seen.
  const opens = Math.max(level ? dayAfter(record.passes.at(-1), next.wait) : 0, record.tried ? dayAfter(record.tried, 1) : 0);
  return opens > now ? { ...base, kind: 'waiting', opens } : { ...base, kind: 'ready' };
}

// Pure. The lines of an exam: `n` of those you know, chosen by chance but so that they share few moves.
export function examLines(lines, n, random = Math.random) {
  const left = usable(lines).filter(isLearned);
  const asked = new Set();
  const out = [];
  while (out.length < n && left.length) {
    const some = Array.from({ length: Math.min(4, left.length) }, () => left[Math.floor(random() * left.length)]);
    const fresh = (l) => l.own.filter((o) => !asked.has(position(o))).length;
    const line = some.reduce((a, b) => (fresh(b) > fresh(a) ? b : a));
    left.splice(left.indexOf(line), 1);
    for (const o of line.own) asked.add(position(o));
    out.push(line);
  }
  return out;
}
// A position is asked about once in an exam, however many of its lines go through it.
export const position = (o) => o.key.slice(0, 8);
export const questions = (lines) => new Set(lines.flatMap((l) => l.own.map(position))).size;

export const passed = (missed, asked) => asked > 0 && missed <= allowed(asked);

export const loadExams = () => getSetting('exams', {});
async function change(unit, how) {
  const all = await loadExams();
  await setSetting('exams', { ...all, [unit]: how(all[unit] || { passes: [] }) });
}
// Saved with the first answer, so that leaving halfway counts as a try.
export const examTried = (unit, now = Date.now()) => change(unit, (r) => ({ ...r, tried: now }));
export const examPassed = (unit, now = Date.now()) => change(unit, (r) => ({ ...r, passes: [...r.passes, now].slice(0, LEVELS.length) }));

// Two devices: the higher level (of two equal ones, the one reached first) and the last try.
export function mergeExams(a = {}, b = {}) {
  const out = { ...b };
  for (const [id, x] of Object.entries(a)) {
    const y = b[id];
    if (!y) { out[id] = x; continue; }
    const [p, q] = [x.passes || [], y.passes || []];
    const passes = p.length !== q.length ? (p.length > q.length ? p : q) : (p.at(-1) || 0) <= (q.at(-1) || 0) ? p : q;
    out[id] = { passes, ...(x.tried || y.tried ? { tried: Math.max(x.tried || 0, y.tried || 0) } : {}) };
  }
  return out;
}

// "today", "tomorrow", "in 5 days"
export function inDays(t, now = Date.now()) {
  if (dayKey(t) === dayKey(now)) return 'today';
  const days = Math.round((dayAfter(t, 0) - dayAfter(now, 0)) / 864e5);
  return days === 1 ? 'tomorrow' : `in ${days} days`;
}
