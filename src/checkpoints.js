// Weekly and monthly checkpoints: what you did in the last full week or month, next to the one
// before, and what to change. A checkpoint is offered on Today until you have opened it; the
// setting 'checkpointsSeen' holds the latest one opened of each kind: {week: id, month: id}.
import { dayKey } from './srs.js';
import { getSetting, setSetting } from './db.js';
import { activeDays, isCorrespondence, isReviewed, isSlow, weekStart } from './plan.js';

const DAYS_A_WEEK = 5; // training days to aim for
const date = (t, options) => new Date(t).toLocaleDateString('en-GB', options);
const shift = (t, days) => { const d = new Date(t); d.setDate(d.getDate() + days); return d.getTime(); };

// Pure. The last full week (Monday to Sunday) or month before `now`, or the one `back` before
// that: {kind, id, from, to, name}, where `to` is the first moment after it.
export function period(kind, now = Date.now(), back = 0) {
  if (kind === 'week') {
    const to = shift(weekStart(now), -7 * back);
    const from = shift(to, -7);
    const [a, b] = [from, shift(to, -1)];
    const sameMonth = new Date(a).getMonth() === new Date(b).getMonth();
    return { kind, id: dayKey(from), from, to, name: `${date(a, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'long' })} to ${date(b, { day: 'numeric', month: 'long' })}` };
  }
  const d = new Date(now);
  const from = new Date(d.getFullYear(), d.getMonth() - 1 - back, 1).getTime();
  const to = new Date(d.getFullYear(), d.getMonth() - back, 1).getTime();
  return { kind, id: dayKey(from).slice(0, 7), from, to, name: date(from, { month: 'long', year: 'numeric' }) };
}

// Pure. What happened in a period. `opening` is the share of games in which you did not leave your
// lines first, `blunders` the big mistakes in each reviewed game; both are null after too few games.
export function summary({ from, to, kind }, { reviewLog = {}, log = {}, games = [], puzzleState = {} }) {
  const time = (day) => new Date(`${day}T12:00`).getTime();
  const inside = (t) => t >= from && t < to;
  const days = Object.entries(activeDays(reviewLog, log)).filter(([day, n]) => n && inside(time(day))).map(([day]) => day);
  const total = (what) => days.reduce((n, day) => n + (log[day]?.[what] || 0), 0);
  const own = games.filter((g) => inside(g.endTime || 0));
  const real = own.filter((g) => g.source !== 'practice');
  const least = kind === 'week' ? 2 : 5;
  const mean = (list, value) => (list.length >= least ? list.reduce((n, g) => n + value(g), 0) / list.length : null);
  const rated = Object.entries(puzzleState.history || {}).filter(([day]) => time(day) < to).sort(([a], [b]) => (a < b ? -1 : 1)).at(-1);
  return {
    days: days.length, moves: days.reduce((n, day) => n + (reviewLog[day] || 0), 0), lines: total('lines'), puzzles: total('puzzles'), vision: total('vision'),
    slow: own.filter(isSlow).length, correspondence: own.filter(isCorrespondence).length,
    unreviewed: own.filter((g) => (isSlow(g) || isCorrespondence(g)) && !isReviewed(g)).length,
    opening: mean(real.filter((g) => g.deviation && g.deviation.type !== 'none' && g.deviation.entered !== false), (g) => (g.deviation.type === 'me' ? 0 : 1)),
    blunders: mean(real.filter(isReviewed), (g) => g.analysis.flags.filter((f) => f.severity === 'blunder').length),
    rating: rated ? rated[1] : null,
  };
}

// Pure. What to change next, the most useful first, two things at most: [{text, go}], where `go`
// names a page to open or is null. An empty list means carry on.
export function advice(p, now, before, size) {
  const weeks = (p.to - p.from) / (7 * 864e5);
  const out = [];
  if (now.days < Math.round(DAYS_A_WEEK * weeks) - 1) out.push({ text: `Train on more days, even if it is only the reviews. Aim for ${DAYS_A_WEEK} days a week.`, go: null });
  if (now.unreviewed) out.push({ text: `Review the ${now.unreviewed === 1 ? 'game' : `${now.unreviewed} games`} you haven’t looked at yet.`, go: 'games' });
  if (now.opening !== null && (now.opening < 0.5 || (before.opening !== null && now.opening < before.opening - 0.1))) out.push({ text: 'You often leave your lines first. Practise the positions under Where I go wrong.', go: 'report' });
  if (now.blunders !== null && (now.blunders > 2 || (before.blunders !== null && now.blunders > before.blunders + 0.3))) out.push({ text: 'Before every move, ask what the last move threatens and whether yours is safe.', go: 'mistakes' });
  if (now.slow < Math.floor(size.games * weeks)) out.push({ text: `Play ${size.games} games of 10 minutes or more each week.`, go: null });
  if (now.rating !== null && before.rating !== null && now.rating < before.rating - 40) out.push({ text: 'Slow down on puzzles: see the whole line before you move.', go: 'puzzles' });
  return out.slice(0, 2);
}

// Pure. A whole checkpoint: {period, now, before, advice}.
export function checkpoint(kind, data, size, at = Date.now()) {
  const p = period(kind, at);
  const [now, before] = [summary(p, data), summary(period(kind, at, 1), data)];
  return { period: p, now, before, advice: advice(p, now, before, size) };
}

// Pure. The kinds of checkpoint waiting to be opened. A time without any training or games has none.
export function waitingCheckpoints(data, seen = {}, at = Date.now()) {
  return ['week', 'month'].filter((kind) => {
    const p = period(kind, at);
    const s = summary(p, data);
    return seen[kind] !== p.id && (s.days || s.slow || s.correspondence);
  });
}

export async function markSeen({ kind, id }) {
  await setSetting('checkpointsSeen', { ...await getSetting('checkpointsSeen', {}), [kind]: id });
}
