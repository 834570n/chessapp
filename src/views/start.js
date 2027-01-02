// The first screen of a new player: an opening for each situation (src/starters.js), with a good set for beginners
// already picked, or any of the openings one by one. Nothing is assumed: only what is picked here is
// installed and planned (src/training.js). Someone who has used the app elsewhere brings that over instead.
import { h, clear, toast } from '../ui.js';
import { notationHelp } from '../glossary.js';
import { PATH } from '../path.js';
import { sideHead, sideTag } from '../side.js';
import { STARTERS } from '../starters.js';
import { Chess } from 'chess.js';
import { Chessground } from '../chessboard.js';
import { PLANS } from '../plans.js';
import { WHOLE, addOpenings, needsChoice, takeWholeCourse } from '../training.js';
import '../today.css';
import '../puzzles.css';
import '../favorites.css';

export function startView(root, params, navigate) {
  let destroyed = false;
  const picked = new Set();
  const done = () => navigate('start', { chosen: true });

  const go = h('button', { class: 'btn accent big', disabled: true, onclick: () => finish(() => addOpenings([...picked])) }, 'Start learning');
  const tally = h('h2', { 'aria-live': 'polite' }, 'Nothing picked yet');
  const whole = h('button', { class: 'btn', onclick: () => finish(takeWholeCourse) }, 'Take it all');
  async function finish(save, button = go) {
    button.disabled = true; go.disabled = true; whole.disabled = true;
    try { await save(); } catch (e) { toast(e.message, 6000); }
    if (destroyed) return;
    // What could not be installed now is installed at the next start.
    if (await needsChoice()) { button.disabled = false; whole.disabled = false; go.disabled = !picked.size; } else done();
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
    if (!destroyed) showStarters();
  }

  // One opening for each situation. Taking another swaps it, and tapping the one you have leaves it out.
  const taken = new Map(STARTERS.map((s) => [s, s.options[0]]));
  function showStarters() {
    const begin = h('button', { class: 'btn accent big', onclick: () => finish(() => addOpenings([...taken.values()].flatMap((o) => o.openings)), begin) });
    const marks = [];
    const draw = () => {
      for (const m of marks) m();
      begin.disabled = !taken.size;
      begin.textContent = !taken.size ? 'Pick at least one' : taken.size === 1 ? 'Start with this one' : `Start with these ${taken.size}`;
    };
    const option = (s, o) => {
      const mark = h('span', { class: 'lesson-num', 'aria-hidden': 'true' });
      const b = h('button', { class: 'pick-option', role: 'checkbox', 'data-pick': o.id, onclick: () => { if (taken.get(s) === o) taken.delete(s); else taken.set(s, o); draw(); } },
        picture(o.moves, s.side), h('span', { class: 'row-main' }, h('b', {}, o.name), h('span', { class: 'row-sub' }, o.text)), mark);
      marks.push(() => { const on = taken.get(s) === o; b.setAttribute('aria-checked', String(on)); mark.classList.toggle('done', on); mark.textContent = on ? '✓' : ''; });
      return b;
    };
    const swap = STARTERS.some((s) => s.options.length > 1);
    clear(root).append(
      h('div', { class: 'section-head' }, h('h2', {}, 'Pick your openings'), h('p', { class: 'section-idea' }, `These ${taken.size === 3 ? 'three ' : ''}suit beginners. ${swap ? 'Tap another to swap.' : 'Tap one to leave it out.'} New to moves like 1.e4? `, notationHelp())),
      ...STARTERS.map((s) => h('section', { class: 'pick' }, h('div', { class: 'pick-head' }, sideTag(s.side), h('b', {}, s.when)), h('div', { class: 'pick-options' }, ...s.options.map((o) => option(s, o))))),
      h('div', { class: 'pick-go' }, begin,
        h('button', { class: 'link-btn', onclick: showAll }, 'Choose from every opening'),
        h('button', { class: 'link-btn', onclick: () => navigate('settings') }, 'I used Off Book before')));
    draw();
    window.scrollTo(0, 0);
  }

  function picture(moves, side) {
    const el = h('span', { class: 'pick-board' });
    const g = new Chess();
    let last;
    for (const san of moves.split(' ')) last = g.move(san);
    queueMicrotask(() => { if (el.isConnected) Chessground(el, { fen: g.fen(), orientation: side, viewOnly: true, coordinates: false, lastMove: [last.from, last.to] }); });
    return el;
  }

  function showAll() {
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: showStarters }, '‹ Back')),
      h('div', { class: 'section-head' }, h('h2', {}, 'What do you want to learn?'), h('p', { class: 'section-idea' }, 'Pick one opening or several. You can add more at any time. New to moves like 1.e4? ', notationHelp())),
      group('white', 'The London starts with 1.d4, all the others with 1.e4.'),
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
