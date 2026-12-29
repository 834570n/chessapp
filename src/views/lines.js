// The lines of an opening on its page, as text: each row is a stretch of moves without a choice, and
// opens to the rows it splits into. The row you opened last has the notes of its moves under it.
import '../lineTree.css';
import { h, clear } from '../ui.js';
import { isLearned } from '../course.js';
import { notation } from '../book.js';
import { annotated, buildMap, shownMoves } from '../lineTree.js';

const keyOf = (stop) => stop.sans.join(' ');
// "2…Nc6 3.Bc4", with the marks of the lessons.
export const written = (stop, from = stop.from, to = stop.sans.length) => notation([...stop.sans.slice(0, from), ...annotated(stop, from, to).map((m) => m.san)], from).replaceAll('-', '\u2060-\u2060'); // castling stays on one line

// What was open, for coming back from a lesson, the board or a test.
const kept = new Map();

// place: a name for this card, to remember what is open on it.
// go: { test(lines, from), explore(sans), learn(line) }
export function linesCard({ lines, side, openings, title, place, go }) {
  const tree = buildMap(lines, side, openings);
  const { root, stops } = tree;
  const rows = root.kids.length ? root.kids : [root];
  const was = kept.get(place) || { open: [], at: null, left: false };
  kept.set(place, was);
  const find = new Map(stops.map((s) => [keyOf(s), s]));
  const open = new Set(was.open.map((k) => find.get(k)).filter(Boolean));
  let at = find.get(was.at) || null; // the row with its notes on view
  const list = h('div', { class: 'ln-list' });
  const all = h('button', { class: 'btn small', onclick: () => {
    if (open.size) open.clear(); else for (const s of stops) if (s.kids.length) open.add(s);
    at = null;
    draw();
  } });
  const card = h('div', { class: 'card compact ln-card' },
    h('div', { class: 'block-head' }, h('b', {}, title), h('span', { class: 'muted small' }, `${root.learned} of ${lines.length} learned`)),
    rows[0] !== root ? h('div', { class: 'ln-start muted' }, `${root.sans.length ? `After ${written(root)}` : 'From the start'}`) : '',
    h('div', { class: 'btnrow' },
      h('button', { class: 'btn small accent', onclick: () => leave(() => go.test(root)) }, 'Test my memory'),
      rows.some((s) => s.kids.length) ? all : ''),
    list);

  function leave(to) { was.left = true; to(); }
  function tap(stop) {
    if (open.has(stop)) { open.delete(stop); if (at === stop) at = null; } else { open.add(stop); at = stop; }
    // Notes that close above the row must not move it from under your finger.
    const y = card.querySelector(`[data-n="${stop.id}"]`).getBoundingClientRect().top;
    draw();
    const row = card.querySelector(`[data-n="${stop.id}"]`);
    window.scrollBy(0, row.getBoundingClientRect().top - y);
    row.focus({ preventScroll: true });
  }
  function show(stop) {
    for (let x = stop; x; x = x.parent) open.add(x);
    at = stop;
    draw();
    card.querySelector(`[data-n="${stop.id}"]`).scrollIntoView({ block: 'center' });
  }

  function draw() {
    Object.assign(was, { open: [...open].map(keyOf), at: at && keyOf(at) });
    all.textContent = open.size ? 'Close all' : 'Open all';
    clear(list).append(...rows.map(item));
  }
  function item(stop) {
    const isOpen = open.has(stop);
    const first = stop.from + shownMoves(stop, side); // the move you meet and your answer stand out
    const done = stop.learned === stop.lines.length;
    return h('div', { class: `ln-item ${stop.learned ? 'started' : ''}` },
      h('button', { class: `ln-row ${stop === at ? 'here' : ''}`, 'data-n': stop.id, 'aria-expanded': String(isOpen), onclick: () => tap(stop) },
        h('span', { class: 'ln-mark', 'aria-hidden': 'true' }, stop.kids.length ? (isOpen ? '▾' : '▸') : '•'),
        h('span', { class: 'ln-text' }, h('b', {}, written(stop, stop.from, first)), stop.sans.length > first ? ` ${written(stop, first).replace(/^\d+…/, '')}` : '', stop.name ? h('span', { class: 'ln-name muted' }, ` ${stop.name}`) : ''),
        done ? h('span', { class: 'ln-count ok', title: 'Learned' }, '✓') : stop.kids.length ? h('span', { class: 'ln-count muted', title: `${stop.lines.length} lines` }, String(stop.lines.length)) : ''),
      stop === at ? about(stop) : '',
      isOpen && stop.kids.length ? h('div', { class: 'ln-kids' }, ...stop.kids.map(item)) : '');
  }
  function about(stop) {
    const { line } = stop;
    const notes = annotated(stop).filter((m) => m.note);
    return h('div', { class: 'ln-about' },
      line && !stop.kids.length ? h('p', {}, line.summary) : '',
      ...notes.map((m) => h('p', {}, h('b', {}, `${notation([...stop.sans.slice(0, m.at), m.san], m.at)} `), m.note)),
      ...stop.same.slice(0, 2).map((o) => h('button', { class: 'ln-same', onclick: () => show(o) }, `⇄ Same position as in ${written(o, o.from, o.from + shownMoves(o, side))}${o.name ? ` (${o.name})` : ''}`)),
      h('div', { class: 'btnrow' },
        line ? h('button', { class: 'btn small', onclick: () => leave(() => go.learn(line)) }, isLearned(line) ? 'Review line' : 'Learn line') : '',
        h('button', { class: 'btn small', onclick: () => leave(() => go.explore(stop.sans)) }, 'Explore'),
        stop.kids.length ? h('button', { class: 'btn small', onclick: () => leave(() => go.test(stop)) }, 'Test from here') : ''));
  }

  draw();
  // Back on the row you left from.
  if (was.left) {
    was.left = false;
    if (at) requestAnimationFrame(() => card.querySelector('.ln-row.here')?.scrollIntoView({ block: 'center' }));
  }
  return card;
}
