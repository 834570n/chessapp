// Your lines as a tree, shown as text that opens where they split (src/views/lines.js).
//
// A stop on the map is a stretch of moves with no choice in it: it ends where your lines part, or
// where one of them ends.
import { Chess } from 'chess.js';
import { positionId } from './lineFormat.js';
import { fenKey, START_FEN } from './pgn.js';
import { shortName } from './branches.js';
import { isLearned } from './course.js';

// The map of one side's `lines` (as loadLines gives them). `openings` is the map of branches.json,
// for the names. A stop is
//   { id, parent, depth, sans, from, lines, learned, kids, name, line, fen, same }
// `sans` are all the moves up to its end, of which it plays those after `from`;
// `line` is the line that ends here; `same` the stops elsewhere on the map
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

// How many moves of a stop stand out: the one you meet at the split before it, and your answer.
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
