// Your lines as a tree: shown as text that opens where they split (src/views/lines.js), and the
// questions that ask for it from memory.
//
// A stop on the map is a stretch of moves with no choice in it: it ends where your lines part, or
// where one of them ends.
import { Chess } from 'chess.js';
import { positionId } from './lineFormat.js';
import { fenKey, START_FEN } from './pgn.js';
import { textHash } from './repertoire.js';
import { shortName } from './branches.js';
import { isLearned } from './course.js';

const DAY = 864e5;
// Days until a question comes back, after the first, second, … time in a row you knew it.
export const WAITS = [1, 3, 7, 16, 35, 90];

// The map of one side's `lines` (as loadLines gives them). `openings` is the map of branches.json,
// for the names. A stop is
//   { id, parent, depth, sans, from, lines, learned, kids, asks, name, line, fen, same }
// `sans` are all the moves up to its end, of which it plays those after `from`; `asks` whether the
// choice at its end is yours; `line` the line that ends here; `same` the stops elsewhere on the map
// that this one shares a position with.
export function buildMap(lines, side, openings = null) {
  const top = { san: null, next: new Map(), lines: [], end: null };
  for (const line of lines) {
    if (line.side !== side || (line.start && fenKey(line.start) !== fenKey(START_FEN)) || !line.sans.length) continue;
    let n = top;
    n.lines.push(line);
    for (const san of line.sans) {
      if (!n.next.has(san)) n.next.set(san, { san, next: new Map(), lines: [], end: null });
      n = n.next.get(san);
      n.lines.push(line);
    }
    n.end ||= line;
  }
  const stops = [];
  const met = new Map(); // position → the stops it is in
  const chess = new Chess();
  const walk = (first, parent, before) => {
    const stop = { id: stops.length, parent, depth: parent ? parent.depth + 1 : 0, from: before.length, lines: first.lines, learned: first.lines.filter(isLearned).length, kids: [], same: [] };
    stops.push(stop);
    const sans = [...before];
    let n = first;
    let name = '';
    let played = 0;
    const step = () => {
      if (n.san) { chess.move(n.san); sans.push(n.san); played++; }
      const id = positionId(chess.fen());
      if (!met.has(id)) met.set(id, []);
      met.get(id).push(stop);
      const at = openings?.index.get(id);
      if (at !== undefined) name = openings.name[at] || name;
    };
    step();
    while (n.next.size === 1 && !n.end) { [n] = n.next.values(); step(); }
    stop.sans = sans;
    stop.fen = chess.fen();
    stop.asks = (chess.turn() === 'w') === (side === 'white');
    stop.line = n.end;
    stop.opening = name || parent?.opening || '';
    stop.name = !n.next.size && n.end ? n.end.name : shortName(name, parent?.opening || '');
    const kids = [...n.next.values()].sort((a, b) => b.lines.length - a.lines.length);
    for (const k of kids) stop.kids.push(walk(k, stop, sans));
    for (; played; played--) chess.undo();
    return stop;
  };
  const root = walk(top, null, []);
  // Two roads to one position: note it once, where they first meet.
  for (const list of met.values()) {
    for (const a of list) for (const b of list) if (a.id < b.id && !joined(a, b)) { a.same.push(b); b.same.push(a); }
  }
  return { side, root, stops };
}

// Whether one of the stops is on the way to the other, or the roads to them have met already.
function joined(a, b) {
  if (isBelow(a, b) || isBelow(b, a)) return true;
  for (let x = a; x; x = x.parent) for (let y = b; y; y = y.parent) if (x.same.includes(y)) return true;
  return false;
}

export const isBelow = (stop, top) => { for (let x = stop; x; x = x.parent) if (x === top) return true; return false; };

// How many moves of a stop answer a question about the split before it: the choice, and your answer to it.
export function shownMoves(stop, side) {
  if (!stop.parent) return Math.min(stop.sans.length, 3);
  const yours = (stop.from % 2 === 0) === (side === 'white');
  return Math.min(stop.sans.length - stop.from, yours ? 1 : 2);
}

// The moves of a stop from move `from` on, with the marks (?, ??) and the notes the lessons give them:
// [{ at, san, note }].
export function annotated(stop, from = stop.from, to = stop.sans.length) {
  const say = (key, i) => { for (const l of stop.lines) { const x = l[key]?.[i]; if (x?.length) return x; } return null; };
  return stop.sans.slice(from, to).map((san, k) => ({ at: from + k, san: san + (say('marks', from + k) || ''), note: say('notes', from + k)?.[0] || '' }));
}

// ---- From memory ------------------------------------------------------------------------

// The questions of a map in its order; only those about some lines (a set of their ids), after their
// first `from` moves, if given:
//   road   the moves you are not shown: how does it go on from here?
//   fork   which ways does it go from here, and what do you play in each?
export function questions(map, { ids = null, from = 0 } = {}) {
  const out = [];
  const visit = (stop) => {
    const shown = stop.from + shownMoves(stop, map.side);
    // A single move of your opponent's says nothing.
    if (stop.sans.length > shown + 1) out.push({ kind: 'road', stop, shown, size: stop.sans.length - shown, key: `${map.side[0]}r${textHash(stop.sans.join(' '))}` });
    if (stop.kids.length > 1) out.push({ kind: 'fork', stop, shown: stop.sans.length, size: stop.kids.length, key: `${map.side[0]}f${textHash(stop.sans.join(' '))}` });
    for (const k of stop.kids) visit(k);
  };
  visit(map.root);
  return ids ? out.filter((q) => q.stop.sans.length >= from && q.stop.lines.some((l) => ids.has(l.id))) : out;
}

// The next questions to ask, at most `count`: what is due, then what you have not been asked,
// nearest the start first, then what is due soonest. They come in the order of the map.
export function pickQuestions(all, record, { now = Date.now(), count = 8 } = {}) {
  const rank = (q) => { const r = record[q.key]; return !r ? 1 : r.due <= now || q.size > r.size ? 0 : 2; };
  const order = (q) => (record[q.key] ? record[q.key].due : q.stop.depth);
  const chosen = new Set([...all].sort((a, b) => rank(a) - rank(b) || order(a) - order(b)).slice(0, count));
  return all.filter((q) => chosen.has(q));
}

// What is kept of an answer. `size` is how much there was to know: with a new line in it, the
// question is due again.
export function answered(record, { key, size }, knew, now = Date.now()) {
  const run = knew ? (record[key]?.run || 0) + 1 : 0;
  return { ...record, [key]: { run, size, at: now, due: knew ? now + WAITS[Math.min(run, WAITS.length) - 1] * DAY : now } };
}

// Two devices' records: the later answer to each question counts.
export function mergeRecall(a = {}, b = {}) {
  const out = { ...a };
  for (const [k, r] of Object.entries(b)) if (!out[k] || r.at > out[k].at) out[k] = r;
  return out;
}
