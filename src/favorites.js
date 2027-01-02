// "My openings": the map sections someone keeps at the top of Openings, in their own order. They are shortcuts only.
// What is learned is the plan (src/training.js): a star never changes it, or any progress.
import { getSetting, setSetting } from './db.js';
import { ancestors, section } from './openingMap.js';
import { PATH } from './path.js';
import { STARTERS } from './starters.js';
import { loadLines } from './course.js';
import { loadFocus, loadTraining } from './training.js';
import { sidesOf, SIDES } from './side.js';

export const loadFavorites = async () => (await loadFocus()).filter(section);

// One change at a time: two quick taps must not overwrite each other.
let last = Promise.resolve();
const change = (how) => {
  const mine = last.then(async () => { const next = how(await loadFavorites()); await setSetting('focusSections', next); return next; });
  last = mine.catch(() => {});
  return mine;
};

// Adds a section or takes it off. Returns whether it is one of them now.
export const toggleFavorite = async (id) => (await change((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]))).includes(id);

// Pure. The list with `id` in the place of its neighbour `other`, and the other way round.
export const swapped = (list, id, other) => list.map((x) => (x === id ? other : x === other ? id : x));
export const swapFavorites = (id, other) => change((list) => (list.includes(id) && list.includes(other) ? swapped(list, id, other) : list));

// Pure. Favorites by the side they are played from, each in the saved order: [{side, ids}]. One played from both
// sides is under White, and one without a side comes last.
export function bySide(ids, idx, guides) {
  const sideOf = (id) => sidesOf(id, idx.total(id), guides)[0] || null;
  return [...SIDES, null].map((side) => ({ side, ids: ids.filter((id) => sideOf(id) === side) })).filter((g) => g.ids.length);
}

// The openings that teach lines in a map section and are not in the plan yet: [{unit, count}].
export async function notInPlan(sectionId) {
  const { chosen, openings } = await loadTraining();
  if (!chosen) return []; // the whole course has them all
  const { lines } = await loadLines();
  const inside = (l) => l.section && (l.section === sectionId || ancestors(l.section).some((a) => a.id === sectionId));
  return PATH.filter((u) => !openings.includes(u.id) && lines.get(u.id).some(inside)).map((u) => ({ unit: u, count: lines.get(u.id).length }));
}

// Good openings to begin with that are not favorites yet.
export const suggested = (ids) => STARTERS.flatMap((s) => s.options).map((o) => o.section).filter((id) => !ids.includes(id));
