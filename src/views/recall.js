// Test my memory: where your lines split and how they go on, asked without showing them. The
// questions come from src/lineTree.js. You say the answer to yourself, look, and mark it.
import { Chess } from 'chess.js';
import { Chessground } from '../chessboard.js';
import '../lineTree.css';
import { h, clear } from '../ui.js';
import { setSetting } from '../db.js';
import { isLearned } from '../course.js';
import { written } from './lines.js';
import { answered, buildMap, pickQuestions, questions, shownMoves } from '../lineTree.js';

// lines: all of yours. of: { side, ids, from }, the lines to ask about and how many moves they
// share; without ids, a whole side, which can be changed. record: the answers so far. learn: opens the next line to learn.
export function recallView(root, { lines, openings, record, of, title, back, learn }) {
  let { side } = of;
  let scope = null;
  let test = null;
  const bar = h('div', { class: 'toolbar' });
  const card = h('div', { class: 'card rc-card' });
  const which = h('div', { class: 'rc-which' }); // learned lines or all
  clear(root).append(bar, which, card);

  // Your learned lines; or all of them, if you ask for that.
  function start() {
    const mine = lines.filter((l) => l.side === side);
    const learned = mine.filter(isLearned);
    const ask = (some) => { if (!some.length) return []; const map = buildMap(some, side, openings); return questions(map, of.ids ? of : {}); };
    const use = learned.length < mine.length ? scope || 'learned' : 'all';
    const list = pickQuestions(ask(use === 'learned' ? learned : mine), record);
    test = { list, i: 0, first: list.length, right: 0, shown: false, board: false, none: !learned.length && use === 'learned' };
    const chip = (on, label, onclick) => h('button', { class: `chip ${on ? 'active' : ''}`, onclick }, label);
    clear(bar).append(
      h('button', { class: 'btn small', 'data-back': true, onclick: back }, '‹ Back'),
      of.ids ? '' : h('div', { class: 'chips' }, ...['white', 'black'].map((s) => chip(side === s, s === 'white' ? 'White' : 'Black', () => { side = s; scope = null; start(); }))),
      h('div', { class: 'spacer' }));
    clear(which).append(learned.length < mine.length ? h('div', { class: 'chips' }, ...['learned', 'all'].map((s) => chip(use === s, s === 'learned' ? 'Learned' : 'All', () => { scope = s; start(); }))) : '');
    next();
  }
  function next() {
    Object.assign(test, { shown: false, board: false });
    if (test.i < test.list.length) ask(test.list[test.i]); else done();
  }

  function ask(q) {
    const s = q.stop;
    const them = side === 'white' ? 'Black' : 'White';
    const text = q.kind === 'road' ? `How does it go on? Say the next ${q.size} moves.`
      : s.asks ? `You know ${q.size} moves here. Which?`
        : `${them} has ${q.size} moves here. What are they, and what do you answer?`;
    // The name of a line has its moves in it, so it comes with the answer.
    const name = !test.shown ? '' : (s.parent && (s.kids.length ? s.opening : s.name)) || title;
    const button = (label, accent, onclick) => h('button', { class: `btn ${accent ? 'accent' : ''}`, onclick }, label);
    clear(card).append(
      h('div', { class: 'muted small' }, `${test.i < test.first ? `Question ${test.i + 1} of ${test.first}` : 'Once more'}${name ? ` · ${name}` : ''}`),
      h('div', { class: 'rc-given' }, q.shown ? written(s, 0, q.shown) : 'From the start'),
      test.shown ? answer(q) : h('p', {}, text),
      test.board ? board(s.sans.slice(0, test.shown ? s.sans.length : q.shown)) : '',
      h('div', { class: 'btnrow' }, ...(test.shown
        ? [button('Not yet', false, () => mark(q, false)), button('Knew it', true, () => mark(q, true))]
        : [test.board ? '' : button('Show board', false, () => { test.board = true; ask(q); }), button('Show answer', true, () => { test.shown = true; ask(q); })])));
  }
  function answer(q) {
    if (q.kind === 'road') return h('div', { class: 'rc-answer' }, h('b', {}, written(q.stop, q.shown)));
    return h('div', { class: 'rc-answer' }, ...q.stop.kids.map((k) => h('div', {}, h('b', {}, written(k, k.from, k.from + shownMoves(k, side))), k.name ? h('span', { class: 'muted small' }, ` ${k.name}`) : '')));
  }
  function board(sans) {
    const game = new Chess();
    for (const m of sans) game.move(m);
    const host = h('div', { class: 'mini-board' });
    const cg = Chessground(host, { fen: game.fen(), orientation: side, viewOnly: true, coordinates: false });
    requestAnimationFrame(() => cg.redrawAll());
    return host;
  }

  // What you missed comes once more at the end; only the first try counts.
  function mark(q, knew) {
    if (test.i < test.first) {
      record = answered(record, q, knew);
      setSetting('mapRecall', record);
      if (knew) test.right++; else test.list.push(q);
    }
    test.i++;
    next();
  }

  function done() {
    const { right, first } = test;
    if (test.none) {
      clear(card).append(h('h3', {}, 'Learn a line first'),
        h('p', {}, `This asks for lines you have learned, and there are none ${of.ids ? 'here' : `as ${side === 'white' ? 'White' : 'Black'}`} yet. Tap All to be asked about the ones you have not learned.`),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn accent', onclick: learn }, 'Learn a line'), h('button', { class: 'btn', onclick: back }, 'Back')));
      return;
    }
    clear(card).append(
      h('h3', {}, !first ? 'Nothing to ask here yet' : right === first ? `All ${first} from memory` : `${right} of ${first} from memory`),
      h('p', {}, !first ? 'These lines have no split to remember.' : right < first ? 'What you missed comes first next time.' : 'These come back in a few days, then after longer and longer gaps.'),
      h('div', { class: 'btnrow' },
        first ? h('button', { class: 'btn accent', onclick: start }, 'More questions') : '',
        h('button', { class: 'btn', onclick: back }, 'Back to my lines')));
  }

  start();
}
