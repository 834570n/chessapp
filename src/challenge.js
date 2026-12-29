// Two ways to test the lines you know: how many moves you can play before the first mistake, and how
// many in a minute. The rules, without the screen (views/challenge.js).
import { getSetting, setSetting } from './db.js';
import { isLearned } from './course.js';

export const MODES = {
  run: { id: 'run', name: 'Perfect run', about: 'Lines you know, in any order. The first mistake ends it.', unit: 'moves without a mistake' },
  race: { id: 'race', name: 'Beat the clock', about: 'A minute on the clock. Finished lines add time, mistakes cost it.', unit: 'moves in time' },
};
export const RACE = { start: 60, line: 4, miss: 3 }; // seconds

export const playable = (lines) => [...lines.values()].flat().filter((l) => l.own.length > 2 && isLearned(l));

// Lines in random order without an end, never the same one twice in a row.
export function* deal(lines, random = Math.random) {
  let last = null;
  while (lines.length) {
    const pack = [...lines];
    for (let i = pack.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [pack[i], pack[j]] = [pack[j], pack[i]]; }
    if (pack.length > 1 && pack[0] === last) pack.push(pack.shift());
    yield* pack;
    last = pack.at(-1);
  }
}

// How many moves of a line to play out before you take over: those it shares with the line just
// played, but always leaving you at least two moves to find.
export function skipTo(line, before) {
  if (!before || before.side !== line.side) return 0;
  let same = 0;
  while (same < line.sans.length && line.sans[same] === before.sans[same]) same++;
  return Math.min(same, line.own.at(-2).at);
}

export const loadBests = () => getSetting('bests', {});
// Saves a score if it is the best so far. Gives {best, isNew}: the best one before or now.
export async function saveScore(mode, score) {
  const bests = await loadBests();
  const isNew = score > (bests[mode] || 0);
  if (isNew) await setSetting('bests', { ...bests, [mode]: score });
  return { best: Math.max(score, bests[mode] || 0), isNew };
}
export function mergeBests(a = {}, b = {}) {
  return Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, Math.max(a[k] || 0, b[k] || 0)]));
}
