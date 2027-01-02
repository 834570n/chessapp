// The first screen of a new player: which openings to learn. Nothing is assumed: only what is picked here is
// installed and planned (src/training.js). Someone who has used the app elsewhere brings that over instead.
import { h, clear, toast } from '../ui.js';
import { notationHelp } from '../glossary.js';
import { PATH } from '../path.js';
import { sideHead } from '../side.js';
import { PLANS } from '../plans.js';
import { WHOLE, addOpenings, needsChoice, takeWholeCourse } from '../training.js';
import '../today.css';
import '../puzzles.css';

export function startView(root, params, navigate) {
  let destroyed = false;
  const picked = new Set();
  const done = () => navigate('start', { chosen: true });

  const go = h('button', { class: 'btn accent big', disabled: true, onclick: () => finish(() => addOpenings([...picked])) }, 'Start learning');
  const tally = h('h2', { 'aria-live': 'polite' }, 'Nothing picked yet');
  const whole = h('button', { class: 'btn', onclick: () => finish(takeWholeCourse) }, 'Take it all');
  async function finish(save) {
    go.disabled = true; whole.disabled = true;
    try { await save(); } catch (e) { toast(e.message, 6000); }
    if (destroyed) return;
    // What could not be installed now is installed at the next start.
    if (await needsChoice()) { whole.disabled = false; go.disabled = !picked.size; } else done();
  }

  const row = (u) => {
    const mark = h('span', { class: 'lesson-num', 'aria-hidden': 'true' });
    const b = h('button', { class: 'row slim path-row', role: 'checkbox', 'aria-checked': 'false', 'data-unit': u.id, onclick: () => {
      const on = !picked.has(u.id);
      if (on) picked.add(u.id); else picked.delete(u.id);
      b.setAttribute('aria-checked', String(on));
      mark.classList.toggle('done', on);
      mark.textContent = on ? '✓' : '';
      go.disabled = !picked.size;
      tally.textContent = picked.size ? `${picked.size} opening${picked.size === 1 ? '' : 's'} picked` : 'Nothing picked yet';
    } }, mark, h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, u.name), h('span', { class: 'row-sub' }, u.when)));
    return b;
  };
  const group = (side, text) => h('div', { class: 'card' }, sideHead(side, text), ...PATH.filter((u) => u.side === side).map(row));

  async function show() {
    if (!(await needsChoice())) { if (!destroyed) done(); return; } // a backup or another device brought a plan
    if (destroyed) return;
    clear(root).append(
      h('div', { class: 'section-head' }, h('h2', {}, 'What do you want to learn?'), h('p', { class: 'section-idea' }, 'Pick one opening or several. You can add more at any time. New to moves like 1.e4? ', notationHelp())),
      group('white', 'All of these start with 1.e4.'),
      group('black', 'Your answers to 1.e4, 1.d4 and the rest.'),
      h('div', { class: 'card' }, tally, h('div', { class: 'btnrow' }, go)),
      h('div', { class: 'card' }, h('h2', {}, PLANS[WHOLE].name), h('p', {}, `${PLANS[WHOLE].about} In stages, the most useful lines first.`), h('div', { class: 'btnrow' }, whole)),
      h('div', { class: 'card' }, h('h2', {}, 'Have your own lines?'), h('p', {}, 'Learn those instead, from a Lichess study, a PGN file or pasted moves. Our openings can join later.'),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn', onclick: () => navigate('import', { first: true, back: 'today' }) }, 'Bring my lines'))),
      h('div', { class: 'card' }, h('h2', {}, 'Used Off Book before?'), h('p', {}, 'Bring your progress over with a backup file or device sync.'),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn', onclick: () => navigate('settings') }, 'Bring my progress'))));
    window.scrollTo(0, 0);
  }
  show();
  return { destroy() { destroyed = true; } };
}
