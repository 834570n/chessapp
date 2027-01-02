// What someone is training: their own choice, saved with their progress and synced like it.
//
// The openings (path.js), their lines (public/data/course.json) and the plans (plans.js) are a catalogue that
// everyone shares. The setting 'training' picks from it:
//   {plan: 'italian-kid'}                 a ready-made plan, with all its openings; `openings` are those added to it
//   {plan: 'chosen', openings: [ids]}     openings someone chose; none yet on a new device
// Without the setting it is the whole course, which is what everyone had before there was a choice.
import { allChapters, allSrs, getSetting, setSetting } from './db.js';
import { PATH, WHOLE_COURSE, unit } from './path.js';
import { isImported } from './importLines.js';
import { IMPORTED, PLANS, planFor, withAdded } from './plans.js';
import { keptAtHand } from './starters.js';
import { seedIfNeeded } from './repertoire.js';
import { syncSrsFromChapters } from './srs.js';

export const WHOLE = 'italian-kid';
const WHOLE_FOCUS = ['friedliver', 'evans', 'dubov', 'kid'];

export const isChosen = (t) => t?.plan === 'chosen';
const inOrder = (ids) => PATH.map((u) => u.id).filter((id) => ids.includes(id));
// The openings that someone on the whole course added to it, and that choice written down.
const added = (ids = []) => inOrder(ids).filter((id) => unit(id).optional);
const wholeWith = (plan, ids) => ({ plan, ...(added(ids).length ? { openings: added(ids) } : {}) });

// Pure. {chosen, openings, stages}: whether the openings were picked one by one, which they are, and the stages
// in which their lines are learned.
export function resolveTraining(t) {
  if (isChosen(t)) return { chosen: true, openings: t.openings.filter(unit), stages: [IMPORTED, ...planFor(t.openings)] };
  const extra = added(t?.openings);
  return { chosen: false, openings: inOrder([...WHOLE_COURSE, ...extra]), stages: [IMPORTED, ...withAdded((PLANS[t?.plan] || PLANS[WHOLE]).stages, extra)] };
}
export const loadTraining = async () => resolveTraining(await getSetting('training', null));

// Pure. Two devices' choices. Openings are only ever added (pausing one is in the learning path), and whoever
// learns the whole course on one device goes on with it on the other.
export function mergeTraining(a, b) {
  if (!a || !b) return a || b;
  if (isChosen(a) && isChosen(b)) return { plan: 'chosen', openings: inOrder([...a.openings, ...b.openings]) };
  const whole = [a, b].find((t) => t.plan && !isChosen(t));
  return wholeWith(whole?.plan || WHOLE, [...(a.openings || []), ...(b.openings || [])]);
}

// When the app starts, before anything is installed: writes down the plan of someone who has been learning
// here already, exactly as it was, and marks a new device as one where nothing has been chosen.
export async function startTraining() {
  if (await getSetting('training', null)) return;
  const known = await getSetting('bundleVersion', 0) || (await allChapters()).length || (await allSrs()).length;
  await setSetting('training', known ? { plan: WHOLE } : { plan: 'chosen', openings: [] }, { stamp: false });
}

// Whoever brought lines of their own can start with those alone.
export const needsChoice = async () => { const t = await getSetting('training', null); return isChosen(t) && !t.openings.length && !(await allChapters()).some(isImported); };

// Installs what the choice now covers. If that fails, the next start of the app tries again.
async function choose(training) {
  await setSetting('training', training);
  await seedIfNeeded();
  await syncSrsFromChapters();
}

// Adds openings to the ones you learn. Someone on the whole course has all but the optional ones.
export async function addOpenings(ids) {
  const t = await getSetting('training', null);
  if (ids.every((id) => resolveTraining(t).openings.includes(id))) return;
  await choose(isChosen(t) ? { plan: 'chosen', openings: inOrder([...t.openings, ...ids]) } : wholeWith(t?.plan || WHOLE, [...(t?.openings || []), ...ids]));
}
export const takeWholeCourse = async () => choose(wholeWith(WHOLE, (await getSetting('training', null))?.openings));

// The map sections kept at the top of Openings (src/favorites.js): the ones you chose, or else your plan's.
export async function loadFocus() {
  const own = await getSetting('focusSections', null);
  if (own) return own;
  const { chosen, openings } = await loadTraining();
  return chosen ? keptAtHand(openings, unit) : WHOLE_FOCUS;
}
