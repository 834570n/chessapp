// The pages of My Games, in one row at the top of each.
import { h } from '../ui.js';

const PAGES = [['games', 'Games'], ['report', 'Where I go wrong'], ['library', 'Library']];
// `open(id)` shows a page that is on this screen already; the others are opened with `navigate`.
export function gamesTabs(active, { navigate, open }) {
  const go = (id) => (id === 'library' ? navigate('library') : open ? open(id) : navigate('games', { tab: id }));
  return h('div', { class: 'chips page-tabs' }, ...PAGES.map(([id, label]) => h('button', { class: `chip ${id === active ? 'active' : ''}`, onclick: () => go(id) }, label)));
}
