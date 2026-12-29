// Openings > the map of your repertoire: every line you have as one tree you can zoom, open up and
// follow, and the same tree with its branches hidden, to call them up from memory. The tree and the
// questions come from src/repertoireMap.js.
import { Chess } from 'chess.js';
import { Chessground } from 'chessground';
import '../repertoireMap.css';
import { h, clear, menu } from '../ui.js';
import { getSetting, setSetting } from '../db.js';
import { loadLines, isLearned } from '../course.js';
import { loadBranches } from '../branches.js';
import { notation } from '../book.js';
import { answered, buildMap, isBelow, layout, pickQuestions, questions, shownMoves } from '../repertoireMap.js';

const BOX = { w: 158, h: 62 };
const STEP = { x: 192, y: 74 };
const EDGE = 12;
const ZOOM = { min: 0.25, max: 1.6, far: 0.7 };
const SVG = 'http://www.w3.org/2000/svg';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
// A line's name in the two lines of a box: without the opening it starts with, and up to a whole word.
const brief = (name) => {
  const text = name.length > 42 ? name.replace(/^[^:]{3,}: /, '') : name;
  return text.length > 42 ? `${text.slice(0, 42).replace(/[ ,:]*\s\S*$/, '')} …` : text;
};
const keyOf = (stop) => stop.sans.join(' ');

// Where you were, for coming back from a lesson or the board.
const last = { side: 'white', zoom: 1, open: { white: null, black: null }, at: { white: null, black: null } };

// go: { back(), explore(sans), learn(line) }
export async function repertoireMap(root, go) {
  const loading = h('div', { class: 'loading' }, 'Drawing your map…');
  clear(root).append(loading);
  const [{ lines: units }, openings, saved] = await Promise.all([loadLines(), loadBranches().catch(() => null), getSetting('mapRecall', {})]);
  if (!loading.isConnected) return; // you went elsewhere
  const lines = [...units.values()].flat();
  let record = saved;
  const maps = {};
  const mapOf = (side) => (maps[side] ||= buildMap(lines, side, openings));
  let map;
  let open; // the stops whose branches are on view
  let at; // the stop you are on
  let test = null; // while you answer from memory

  // ---- The drawing ----
  const boxes = h('div', { class: 'rm-boxes' });
  const roads = document.createElementNS(SVG, 'svg');
  roads.setAttribute('class', 'rm-roads');
  roads.setAttribute('aria-hidden', 'true');
  const paper = h('div', { class: 'rm-paper' }, roads, boxes);
  const sheet = h('div', { class: 'rm-sheet' }, paper);
  const scroll = h('div', { class: 'rm-scroll', role: 'group', 'aria-label': 'Map of your lines' }, sheet);
  const card = h('div', { class: 'card rm-card' });
  const bar = h('div', { class: 'toolbar' });
  const page = h('div', { class: 'rm' }, bar, h('div', { class: 'rm-main' }, scroll, card));
  clear(root).append(page);

  let zoom = last.zoom;
  let size = { w: 0, h: 0 };
  let places = new Map(); // stop → where it is drawn now
  let drawn = new Map(); // stop → its box
  let moving = 0;

  function applyZoom() {
    sheet.style.width = `${size.w * zoom}px`;
    sheet.style.height = `${size.h * zoom}px`;
    paper.style.transform = `scale(${zoom})`;
    page.classList.toggle('far', zoom < ZOOM.far);
    last.zoom = zoom;
  }
  // Zooms on a point of the window (the middle, if none), which stays where it is.
  function setZoom(z, x = scroll.clientWidth / 2, y = scroll.clientHeight / 2) {
    const next = Math.min(ZOOM.max, Math.max(ZOOM.min, z));
    const [px, py] = [(scroll.scrollLeft + x - sheet.offsetLeft) / zoom, (scroll.scrollTop + y - sheet.offsetTop) / zoom];
    zoom = next;
    applyZoom();
    scroll.scrollTo(px * zoom - x, py * zoom - y);
  }
  const fit = () => { setZoom(Math.min(1, scroll.clientWidth / size.w, scroll.clientHeight / size.h)); centre(at, false); };

  function centre(stop, smooth = true) {
    const p = goal.get(stop);
    if (!p) return;
    // Left of the middle, because what follows is on the right. A phone has room for just the two.
    const left = scroll.clientWidth < 600 ? p.x * zoom - EDGE : (p.x + BOX.w / 2) * zoom - scroll.clientWidth * 0.4;
    const top = (p.y + BOX.h / 2) * zoom - scroll.clientHeight / 2;
    scroll.scrollTo({ left, top, behavior: smooth && !calm() ? 'smooth' : 'instant' });
  }

  const visible = (stop) => {
    if (stop.hidden) return [];
    if (!test) return open.has(stop) ? stop.kids : [];
    const now = test.list[test.i];
    if (now && now.stop === stop && !test.shown) return [test.blank];
    if (test.seen.has(stop)) return stop.kids;
    return stop.kids.filter((k) => now && isBelow(now.stop, k));
  };

  let goal = new Map();
  function draw({ glide = true } = {}) {
    if (!test) last.open[map.side] = [...open].map(keyOf);
    else test.blank.depth = (test.list[test.i]?.stop.depth ?? 0) + 1;
    const plan = layout(map.root, visible);
    goal = new Map([...plan.at].map(([s, p]) => [s, { x: EDGE + p.x * STEP.x, y: EDGE + p.y * STEP.y }]));
    size = { w: plan.cols * STEP.x - (STEP.x - BOX.w) + 2 * EDGE, h: plan.rows * STEP.y - (STEP.y - BOX.h) + 2 * EDGE };
    roads.setAttribute('width', size.w);
    roads.setAttribute('height', size.h);
    applyZoom();
    // What opens comes out of the stop before it.
    const from = new Map([...goal].map(([s, p]) => { let x = s; while (x && !places.has(x)) x = x.hidden ? test.list[test.i].stop : x.parent; return [s, (x && places.get(x)) || p]; }));
    for (const [s, el] of drawn) if (!goal.has(s)) { el.remove(); drawn.delete(s); }
    for (const s of goal.keys()) {
      if (!drawn.has(s)) drawn.set(s, box(s));
      dress(s, drawn.get(s));
    }
    boxes.append(...[...goal.keys()].map((s) => drawn.get(s)).filter((el) => !el.isConnected));
    cancelAnimationFrame(moving);
    clear(roads).append(...ways());
    const start = performance.now();
    const frame = (now) => {
      const t = !glide || calm() ? 1 : Math.min(1, Math.max(0, now - start) / 280);
      const e = 1 - (1 - t) ** 3;
      places = new Map([...goal].map(([s, p]) => { const f = from.get(s); return [s, { x: f.x + (p.x - f.x) * e, y: f.y + (p.y - f.y) * e }]; }));
      for (const [s, p] of places) drawn.get(s).style.transform = `translate(${p.x}px, ${p.y}px)`;
      for (const w of roads.children) w.setAttribute('d', w.shape());
      if (t < 1) moving = requestAnimationFrame(frame);
    };
    frame(start);
  }

  function box(stop) {
    if (stop.hidden) return h('div', { class: 'rm-stop blank' }, h('b', {}, '?'));
    return h('button', { class: 'rm-stop', onclick: () => tap(stop) });
  }
  function dress(stop, el) {
    if (stop.hidden) return;
    const n = shownMoves(stop, map.side);
    const more = stop.sans.length > stop.from + n;
    const moves = stop.sans.length ? `${notation(stop.sans.slice(0, stop.from + n), stop.from)}${more ? ' …' : ''}` : 'Start';
    const closed = !test && stop.kids.length > 0 && !open.has(stop);
    el.className = ['rm-stop', stop === at && 'here', stop.learned && 'started', stop.learned === stop.lines.length && 'learned', !stop.kids.length && 'end'].filter(Boolean).join(' ');
    if (stop.kids.length && !test) el.setAttribute('aria-expanded', String(!closed)); else el.removeAttribute('aria-expanded');
    clear(el).append(h('b', {}, moves), stop.name ? h('span', { class: 'rm-name' }, brief(stop.name)) : '', closed ? h('span', { class: 'rm-more', title: count(stop.lines.length, 'line') }, `+${stop.lines.length}`) : '');
  }

  // The roads between the stops, and the dashed ones between two that share a position.
  function ways() {
    const out = [];
    const way = (cls, shape) => { const p = document.createElementNS(SVG, 'path'); p.setAttribute('class', cls); p.shape = shape; out.push(p); return p; };
    for (const s of goal.keys()) {
      for (const k of visible(s)) {
        way(k.hidden ? 'blank' : k.learned ? 'learned' : '', () => {
          const [a, b] = [places.get(s), places.get(k)];
          const [x, y, X, Y] = [a.x + BOX.w, a.y + BOX.h / 2, b.x, b.y + BOX.h / 2];
          return `M${x} ${y}C${x + 24} ${y} ${X - 24} ${Y} ${X} ${Y}`;
        }).style.strokeWidth = `${2 + Math.min(4, Math.log2(k.lines?.length || 1) * 0.7)}px`;
      }
      for (const o of s.same) if (o.id > s.id && goal.has(o)) {
        way('same', () => {
          const [a, b] = [places.get(s), places.get(o)];
          const [x, y, X, Y] = [a.x + 14, a.y + (a.y < b.y ? BOX.h : 0), b.x + 14, b.y + (a.y < b.y ? 0 : BOX.h)];
          const out = Math.min(x, X) - 22;
          return `M${x} ${y}C${out} ${y + (Y - y) * 0.15} ${out} ${Y - (Y - y) * 0.15} ${X} ${Y}`;
        });
      }
    }
    // The roads you know lie on top.
    const top = (p) => (p.classList.contains('learned') ? 1 : 0);
    return out.sort((a, b) => top(a) - top(b));
  }

  // ---- Looking around ----
  function openTo(stop) { for (let x = stop.parent; x; x = x.parent) open.add(x); }
  function choose(stop, { smooth = true } = {}) {
    at = stop;
    openTo(stop);
    last.at[map.side] = keyOf(stop);
    draw();
    showCard();
    centre(stop, smooth);
  }
  function tap(stop) {
    if (dragged) return;
    if (test) return;
    if (stop.kids.length && (stop === at || !open.has(stop))) { if (open.has(stop)) open.delete(stop); else open.add(stop); }
    choose(stop);
  }

  function board(stop) {
    const host = h('div', { class: 'mini-board' });
    const cg = Chessground(host, { fen: stop.fen, orientation: map.side, viewOnly: true, coordinates: false });
    requestAnimationFrame(() => cg.redrawAll());
    return host;
  }

  // Long texts scroll; the buttons under them stay.
  function fill(text, buttons) { clear(card).append(h('div', { class: 'rm-text' }, text), buttons); }

  const total = (stop) => `${count(stop.lines.length, 'line')}${stop.learned ? `, ${stop.learned} learned` : ''}`;
  function showCard() {
    const s = at;
    const qs = questions(map, s);
    const known = qs.filter((q) => record[q.key]?.run > 0).length;
    const line = s.line;
    fill(
      h('div', { class: 'rm-about' }, board(s),
        h('div', { class: 'rm-words' },
          h('h3', {}, s.parent ? (line && !s.kids.length ? line.name : s.opening) : `Your ${map.side === 'white' ? 'White' : 'Black'} repertoire`),
          s.sans.length ? h('div', { class: 'rm-moves' }, notation(s.sans)) : '',
          h('div', { class: 'muted small' }, s.kids.length || !line ? total(s) : isLearned(line) ? 'You have learned this line.' : 'You have not learned this line yet.',
            known ? ` · ${known} of ${qs.length} known from memory` : ''),
          ...s.same.slice(0, 2).map((o) => h('button', { class: 'rm-same', onclick: () => choose(o) }, `⇄ Meets ${notation(o.sans.slice(0, o.from + shownMoves(o, map.side)), Math.max(0, o.from))}${o.name ? ` (${o.name})` : ''}`)))),
      h('div', { class: 'btnrow' },
        qs.length ? h('button', { class: 'btn small accent', onclick: () => startTest(s) }, 'Test my memory') : '',
        line ? h('button', { class: `btn small ${qs.length ? '' : 'accent'}`, onclick: () => go.learn(line) }, isLearned(line) ? 'Review line' : 'Learn line') : '',
        h('button', { class: 'btn small', onclick: () => go.explore(s.sans) }, 'Explore')));
  }

  function showBar() {
    const sides = ['white', 'black'].map((side) => h('button', { class: `chip ${map.side === side ? 'active' : ''}`, onclick: () => show(side) }, side === 'white' ? 'White' : 'Black'));
    const scopes = test && test.few ? [['learned', 'Learned'], ['all', 'All']].map(([id, label]) => h('button', { class: `chip ${test.scope === id ? 'active' : ''}`, onclick: () => startTest(test.top, id) }, label)) : [];
    clear(bar).append(
      test ? h('button', { class: 'btn small', 'data-back': true, onclick: () => endTest() }, '‹ Map') : h('button', { class: 'btn small', 'data-back': true, onclick: go.back }, '‹ Back'),
      h('div', { class: 'chips' }, ...(test ? scopes : sides)),
      h('div', { class: 'spacer' }),
      h('div', { class: 'rm-zoom' },
        h('button', { class: 'btn small', 'aria-label': 'Zoom out', onclick: () => setZoom(zoom / 1.3) }, '−'),
        h('button', { class: 'btn small', 'aria-label': 'Zoom in', onclick: () => setZoom(zoom * 1.3) }, '+')),
      menu([
        { label: 'See the whole map', onclick: fit },
        { label: 'Normal size', onclick: () => { setZoom(1); centre(at); } },
        { label: 'Open every branch', hidden: !!test, onclick: () => { for (const s of map.stops) if (s.kids.length) open.add(s); draw(); fit(); } },
        { label: 'Close every branch', hidden: !!test, onclick: () => { open = new Set([map.root]); choose(map.root); } },
      ]));
  }

  function show(side) {
    map = mapOf(side);
    last.side = side;
    const find = (key) => map.stops.find((s) => keyOf(s) === key);
    open = new Set((last.open[side] || []).map(find).filter(Boolean));
    if (!last.open[side]) { open.add(map.root); if (map.root.kids[0]) open.add(map.root.kids[0]); }
    at = (last.at[side] !== null && find(last.at[side])) || map.root;
    places = new Map();
    clear(boxes);
    drawn = new Map();
    showBar();
    openTo(at);
    draw({ glide: false });
    showCard();
    centre(at, false);
  }

  // ---- From memory ----
  // Your learned lines, if there is something to ask about them; or all.
  function startTest(top, scope = null) {
    const side = map.side;
    const learned = lines.filter((l) => l.side === side && isLearned(l));
    const few = buildMap(learned, side, openings);
    const inFew = few.stops.find((s) => s.sans.length >= top.sans.length && top.sans.every((m, i) => s.sans[i] === m));
    const canFew = !!inFew && learned.length < mapOf(side).root.lines.length && questions(few, inFew).length > 0;
    const use = scope || (canFew ? 'learned' : 'all');
    map = use === 'learned' ? few : mapOf(side);
    const list = pickQuestions(questions(map, use === 'learned' ? inFew : top), record);
    test = { top, scope: use, few: canFew, list, i: 0, shown: false, seen: new Set(), blank: { hidden: true, depth: 0, kids: [], same: [] }, missed: [], right: 0, first: list.length, peek: false };
    places = new Map();
    clear(boxes);
    drawn = new Map();
    if (zoom < ZOOM.far) zoom = 1;
    showBar();
    ask();
  }
  function endTest() {
    test = null;
    show(map.side);
  }

  function ask() {
    const q = test.list[test.i];
    test.shown = false;
    test.peek = false;
    if (q) at = q.stop;
    draw();
    centre(at);
    if (q) askCard(q); else doneCard();
  }

  function askCard(q) {
    const s = q.stop;
    const given = s.sans.slice(0, q.shown);
    const them = map.side === 'white' ? 'Black' : 'White';
    const text = q.kind === 'road' ? `How does it go on? Say the next ${q.size} moves.`
      : s.asks ? `You know ${q.size} moves here. Which?`
        : `${them} has ${q.size} moves here. What are they, and what do you answer?`;
    const name = s.parent && s.kids.length ? s.opening : s.parent ? s.name : '';
    const boardAt = h('div', { class: 'rm-peek' });
    const place = q.kind === 'road' && !test.shown ? { fen: fenAfter(given) } : s;
    const many = test.shown && q.kind === 'fork' && s.kids.length > 4; // then the moves need the room
    if ((test.peek || test.shown) && !many) boardAt.append(board(place));
    fill([
      h('div', { class: 'muted small' }, `${test.i < test.first ? `Question ${test.i + 1} of ${test.first}` : 'Once more'}${name ? ` · ${name}` : ''}`),
      h('div', { class: `rm-about ${test.shown ? 'answered' : ''}` }, boardAt.childNodes.length ? boardAt : '',
        h('div', { class: 'rm-words' },
          h('div', { class: 'rm-given' }, given.length ? notation(given) : 'From the start'),
          test.shown ? answer(q) : h('p', {}, text)))],
      h('div', { class: 'btnrow' }, ...(test.shown ? [
        h('button', { class: 'btn', onclick: () => mark(q, false) }, 'Not yet'),
        h('button', { class: 'btn accent', onclick: () => mark(q, true) }, 'Knew it'),
      ] : [
        test.peek ? '' : h('button', { class: 'btn', onclick: () => { test.peek = true; askCard(q); } }, 'Show board'),
        h('button', { class: 'btn accent', onclick: () => { test.shown = true; if (q.kind === 'fork') test.seen.add(s); draw(); askCard(q); centre(s); } }, 'Show answer'),
      ])));
  }
  function answer(q) {
    if (q.kind === 'road') return h('div', { class: 'rm-answer' }, h('b', {}, notation(q.stop.sans, q.shown)));
    const many = q.stop.kids.length > 4;
    return h('div', { class: `rm-answer ${many ? 'many' : ''}` }, ...q.stop.kids.map((k) => h('div', {}, h('b', {}, notation(k.sans.slice(0, k.from + shownMoves(k, map.side)), k.from)), k.name && !many ? h('span', { class: 'muted small' }, ` ${k.name}`) : '')));
  }
  const fenAfter = (sans) => { const c = new Chess(); for (const m of sans) c.move(m); return c.fen(); };

  function mark(q, knew) {
    // What you missed comes once more at the end; only the first try counts.
    if (test.i < test.first) {
      record = answered(record, q, knew);
      setSetting('mapRecall', record);
      if (knew) test.right++; else { test.missed.push(q); test.list.push(q); }
    }
    test.i++;
    const next = test.list[test.i];
    if (next && test.i >= test.first) test.seen.delete(next.stop);
    ask();
  }

  function doneCard() {
    const { right, first, missed, top, scope } = test;
    fill([
      h('h3', {}, right === first ? `All ${first} from memory` : `${right} of ${first} from memory`),
      h('p', {}, missed.length ? 'What you missed comes first next time. Before a game, try drawing this part of the map on paper.' : 'These come back in a few days, then after longer and longer gaps.')],
      h('div', { class: 'btnrow' },
        h('button', { class: 'btn accent', onclick: () => startTest(top, scope) }, 'More questions'),
        h('button', { class: 'btn', onclick: () => endTest() }, 'Back to the map')));
  }

  // ---- Moving the map: scrolling is the browser's; a mouse can drag it, two fingers zoom ----
  let dragged = false;
  scroll.addEventListener('pointerdown', (e) => {
    dragged = false;
    if (e.pointerType !== 'mouse' || e.button) return;
    const from = { x: e.clientX, y: e.clientY, left: scroll.scrollLeft, top: scroll.scrollTop };
    const move = (m) => {
      if (!dragged && Math.hypot(m.clientX - from.x, m.clientY - from.y) < 5) return;
      dragged = true;
      scroll.classList.add('dragging');
      scroll.scrollTo(from.left - m.clientX + from.x, from.top - m.clientY + from.y);
    };
    const up = () => { scroll.classList.remove('dragging'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
  let pinch = null;
  const fingers = (e) => {
    const [a, b] = e.touches;
    const r = scroll.getBoundingClientRect();
    return { apart: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top };
  };
  scroll.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { pinch = { ...fingers(e), zoom }; e.preventDefault(); } }, { passive: false });
  scroll.addEventListener('touchmove', (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const f = fingers(e);
    scroll.scrollBy(pinch.x - f.x, pinch.y - f.y);
    Object.assign(pinch, { x: f.x, y: f.y });
    setZoom(pinch.zoom * (f.apart / pinch.apart), f.x, f.y);
  }, { passive: false });
  for (const type of ['touchend', 'touchcancel']) scroll.addEventListener(type, () => { pinch = null; });
  // Safari would zoom the page as well.
  scroll.addEventListener('gesturestart', (e) => e.preventDefault());
  scroll.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const r = scroll.getBoundingClientRect();
    setZoom(zoom * Math.exp(-e.deltaY / 300), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });

  show(last.side);
}
