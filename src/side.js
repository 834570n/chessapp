// Which side an opening teaches you to play, shown the same way everywhere: a white or a black label.
import { h } from './ui.js';
import { ancestors } from './openingMap.js';

export const SIDES = ['white', 'black'];
const NAME = { white: 'White', black: 'Black' };

// "You play White" on white, "You play Black" on black. `text` says something else, such as a number of chapters.
export const sideTag = (side, text = `You play ${NAME[side]}`, title = '') => h('span', { class: `side-tag ${side}`, title }, text);

// The heading over the openings of one side.
export const sideHead = (side, text = '') => h('div', { class: `side-head ${side}` }, h('h2', {}, `You play ${NAME[side]}`), text ? h('span', {}, text) : '');

// Pure. The sides you play a map section from: those of your chapters in it, or else of the guides to it.
// `totals` is a section's total in the section index.
export function sidesOf(sectionId, totals, guides = []) {
  const own = SIDES.filter((s) => totals?.[s] > 0);
  if (own.length) return own;
  const inside = (id) => id === sectionId || ancestors(id).some((a) => a.id === sectionId);
  return SIDES.filter((s) => guides.some((g) => g.side === s && inside(g.section)));
}
