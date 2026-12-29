// One short line that leads somewhere: its sign, what it is, and a number. Today and Drill use it for
// everything that is not the next step. sign: a name in STEP_SIGNS.
import { h } from '../ui.js';
import { STEP_SIGNS } from '../art/index.js';
import '../today.css';

export function alsoRow(sign, title, text, { value = '', go, href, cls = '' } = {}) {
  const inside = [
    h('span', { class: `step-tile step-${sign}`, 'aria-hidden': 'true', html: STEP_SIGNS[sign] }),
    h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, title), h('span', { class: 'row-sub' }, text)),
    value ? h('b', { class: 'also-value' }, value) : '', h('span', { class: 'chev' }, '›')];
  return href ? h('a', { class: `row slim also-row ${cls}`, href, target: '_blank', rel: 'noopener' }, ...inside) : h('button', { class: `row slim also-row ${cls}`, onclick: go }, ...inside);
}
