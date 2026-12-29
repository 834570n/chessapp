// The roads between openings: for any position, which moves branch into which openings, which of
// them transpose (reach a position that is usually reached another way), and which of your own
// lines go along. Used by the Branches panel (src/branchPanel.js) and the opening tables.
//
// public/data/branches.json is built by scripts/build-branches.mjs. Its positions are numbered;
// for each one it has the move and the position it usually comes from, its name if it has one,
// White's score, how many master games reached it and the percentage (`part`) of games that took the
// usual move there. `others` are all the other moves between two of the positions, [from, move, to,
// percentage]: the transpositions.
import { Chess } from 'chess.js';
import { positionId } from './lineFormat.js';
import { movesAt } from './bookTree.js';
import { file } from './book.js';
import { chapter as chapterOf } from './bookChapters.js';
import { displayName } from './openingMap.js';

// A move that costs this much (hundredths of a pawn) is a mistake: nobody is led along it.
export const TOO_MUCH = 80;
const FAR = 4; // how many moves ahead to look for transpositions
const CROSSINGS = 5;
const FOLLOW = 3; // replies shown behind a branch

const mapFile = file('branches');
let read = null;
export async function loadBranches() { read ||= readBranches(await mapFile()); return read; }

export function readBranches(data) {
  const { from, cp, games, part, chapters, names } = data;
  const sans = data.sans.split(' ');
  const index = new Map(from.map((_, i) => [data.ids.slice(8 * i, 8 * i + 8), i]));
  const outs = from.map(() => []);
  const roads = from.map(() => []);
  from.forEach((f, i) => { if (f >= 0) outs[f].push({ san: sans[i], to: i, part: part[i], usual: true }); });
  for (const [f, san, to, share] of data.others) { outs[f].push({ san, to, part: share, usual: false }); roads[to].push({ from: f, san }); }
  for (const list of outs) list.sort((a, b) => games[b.to] - games[a.to]);
  // What a position has not got itself, it has from the one before it.
  const inherit = (own) => {
    const out = own.map((x) => (x < 0 ? undefined : x));
    const get = (i) => (i < 0 ? -1 : (out[i] ??= get(from[i])));
    return own.map((_, i) => get(i));
  };
  const name = inherit(data.name).map((n) => names[n] || '');
  const chapter = inherit(data.chapter).map((n) => chapters[n] || null);
  return { index, sans, from, cp, games, outs, roads, name, chapter, named: data.name.map((n) => n >= 0), key: data.chapter.map((n) => chapters[n] || null) };
}

const at = (map, fen) => map.index.get(positionId(fen)) ?? -1;

// The usual moves to a position.
export function usualMoves(map, i) {
  const out = [];
  for (let n = i; map.from[n] >= 0; n = map.from[n]) out.unshift(map.sans[n]);
  return out;
}

const family = (name) => name.split(':')[0];
const VAGUE = /^(King's Pawn Game|Queen's Pawn Game|King's Knight Opening)$/; // says no more than the first moves do
const PLAIN = /^Normal( \w+)?$/;
// "Italian Game: Two Knights Defense, Fritz Variation" from the Two Knights is "Fritz Variation".
// Gives '' when the name says nothing new.
export function shortName(name, current = '') {
  if (!name || name === current) return '';
  const [head, tail = ''] = name.split(/: (.*)/);
  if (!tail) return head;
  if (head !== family(current)) return VAGUE.test(head) ? tail : name;
  const have = current.slice(head.length + 2).split(', ');
  const parts = tail.split(', ');
  while (parts.length > 1 && have.some((h) => h.startsWith(parts[0]))) parts.shift();
  const out = parts.filter((p) => !PLAIN.test(p)).join(', ');
  return out;
}

// What to call an opening you arrive in: the name the rest of the app gives the position, or the
// dataset's, without its finest divisions.
function openingName(map, i) {
  const c = chapterOf(map.key[i]);
  if (c && !displayName(c).includes('(')) return displayName(c);
  const [head, tail = ''] = map.name[i].split(/: (.*)/);
  const first = tail.split(', ')[0];
  return !first || PLAIN.test(first) ? head : `${head}: ${first}`;
}

// Whether two positions are in different openings, as a player would say it.
const apart = (map, a, b) => family(map.name[a]) !== family(map.name[b]);
// Whether the move `o` from position `i` crosses into another opening: one that is usually reached
// another way, or that one of its own positions leads to as well.
const crosses = (map, i, o) => apart(map, i, o.to) && (!o.usual || map.roads[o.to].some((r) => !apart(map, r.from, o.to)));
const lost = (map, a, b, white) => (map.cp[a] === null || map.cp[b] === null ? 0 : (map.cp[a] - map.cp[b]) * (white ? 1 : -1));

// Everything the panel shows for a position:
//   known     whether the position itself is on the map
//   branches  [{ san, uci, share, title, joins, weak, yours, next }], most played first. `title` is
//             the name the move gives the position ('' if it stays what it was), `joins` the opening
//             it transposes to, `yours` your lines that go this way (see linesThrough), `next` the
//             moves after it
//   crossings [{ sans, name }] transpositions to other openings a few moves further on
//   roads     [sans] other move orders that lead here
export function branchesAt(map, tree, fen, { lines = null } = {}) {
  const game = new Chess(fen);
  const legal = game.moves({ verbose: true });
  const white = game.turn() === 'w';
  const here = at(map, fen);
  const current = here < 0 ? '' : map.name[here];
  const played = movesAt(tree, fen);
  const share = new Map((played?.moves || []).map((m) => [m.san, m]));
  const known = new Map(here < 0 ? [] : map.outs[here].map((o) => [o.san, o]));
  const branches = [];
  for (const m of legal) {
    const yours = lines ? linesThrough(lines, fen, m) : null;
    const to = known.get(m.san)?.to ?? at(map, m.after);
    const stats = share.get(m.san);
    // Off the map, only the moves that lead back onto it are worth showing.
    if (!yours && !stats && (to < 0 || (here >= 0 && !known.has(m.san)))) continue;
    const cost = to >= 0 && here >= 0 ? lost(map, here, to, white) : stats && here >= 0 && map.cp[here] !== null ? (map.cp[here] - stats.cp) * (white ? 1 : -1) : 0;
    branches.push({
      san: m.san, uci: m.from + m.to + (m.promotion || ''), to, share: stats ? stats.games / played.total : null,
      title: to >= 0 && map.named[to] ? shortName(map.name[to], current) : '',
      joins: to >= 0 && (here < 0 || crosses(map, here, known.get(m.san))) ? openingName(map, to) : '',
      weak: cost > TOO_MUCH, yours, next: to < 0 ? [] : follow(map, to, lines, m.after),
    });
  }
  const weight = (b) => (b.share || 0) + (b.to >= 0 ? map.games[b.to] / 1e8 : 0);
  branches.sort((a, b) => weight(b) - weight(a));
  return {
    known: here >= 0, name: current, total: played?.total || 0, branches,
    crossings: here < 0 ? [] : crossings(map, here, white), roads: here < 0 ? [] : roadsTo(map, here),
  };
}

// The moves that matter most after a branch: yours, the ones with a name of their own and the
// ones that cross into another opening.
function follow(map, i, lines, fen) {
  const white = fen.split(' ')[1] === 'w';
  const all = map.outs[i].filter((o) => lost(map, i, o.to, white) <= TOO_MUCH).map((o) => ({
    san: o.san, title: map.named[o.to] ? shortName(map.name[o.to], map.name[i]) : '',
    joins: crosses(map, i, o) ? openingName(map, o.to) : '',
    games: map.games[o.to],
  }));
  if (lines) {
    const yours = new Set();
    for (const m of new Chess(fen).moves({ verbose: true })) if (linesThrough(lines, fen, m)?.own) yours.add(m.san);
    for (const o of all) o.yours = yours.has(o.san);
    for (const san of yours) if (!all.some((o) => o.san === san)) all.push({ san, title: '', joins: '', games: 0, yours: true });
  }
  const most = all.reduce((n, o) => Math.max(n, o.games), 0);
  return all.filter((o, k) => k === 0 || o.yours || ((o.title || o.joins) && o.games >= most / 50))
    .sort((a, b) => Number(b.yours || 0) - Number(a.yours || 0) || b.games - a.games).slice(0, FOLLOW);
}

// Transpositions to other openings within the next few moves, without mistakes on the way: one way
// into each opening, the likeliest first.
function crossings(map, here, white) {
  const found = new Map();
  let level = [{ i: here, sans: [], odds: 1 }];
  const seen = new Set([here]);
  for (let depth = 0; depth < FAR; depth++) {
    const next = [];
    const mover = depth % 2 === 0 ? white : !white;
    for (const { i, sans, odds } of level) {
      for (const o of map.outs[i]) {
        if (lost(map, i, o.to, mover) > TOO_MUCH) continue;
        const way = [...sans, o.san];
        const p = odds * Math.max(o.part, 0.5) / 100;
        const group = family(map.name[o.to]);
        if (depth > 0 && !VAGUE.test(group) && crosses(map, i, o) && apart(map, here, o.to)) {
          if (!(found.get(group)?.odds >= p)) found.set(group, { sans: way, name: openingName(map, o.to), odds: p });
        }
        if (o.usual && !seen.has(o.to)) { seen.add(o.to); next.push({ i: o.to, sans: way, odds: p }); }
      }
    }
    level = next;
  }
  return [...found.values()].sort((a, b) => b.odds - a.odds).slice(0, CROSSINGS).map(({ sans, name }) => ({ sans, name }));
}

// Other ways into a position, the ones through better-known positions first.
function roadsTo(map, here) {
  return map.roads[here].slice().sort((a, b) => map.games[b.from] - map.games[a.from]).map((r) => [...usualMoves(map, r.from), r.san]);
}

// The openings a line has gone through: [{ ply, name, joins }], one entry each time the name
// changes to another opening or to a variation of it. `fens` are its positions from the start.
export function trail(map, fens) {
  const out = [];
  let before = -1;
  fens.forEach((fen, ply) => {
    const i = at(map, fen);
    if (i < 0) return;
    const last = out.at(-1);
    const crossed = before >= 0 && crosses(map, before, { to: i, usual: map.from[i] === before });
    const joins = crossed && last && family(last.full) !== family(map.name[i]);
    if (map.name[i] && (map.named[i] || joins) && map.name[i] !== last?.full) {
      const name = joins ? openingName(map, i) : shortName(map.name[i], last?.full) || (last ? '' : map.name[i]);
      if (name) out.push({ ply, full: map.name[i], name, joins: !!joins });
      else last.full = map.name[i];
    }
    before = i;
  });
  return out;
}

// ---- Your lines ---------------------------------------------------------------------------

// Which of your lines go through each move and each position. `lines` is what loadLines gives.
export function lineIndex(lines, isLearned) {
  const moves = new Map(); // `${position}${uci}` of your own moves
  const positions = new Map(); // positions where it is your turn
  const add = (m, k, l) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(l); };
  for (const l of [...lines.values()].flat()) {
    const line = { id: l.id, side: l.side, learned: isLearned(l) };
    for (const o of l.own) { add(moves, `${l.side[0]}${o.key}`, line); add(positions, `${l.side[0]}${o.key.slice(0, 8)}`, line); }
  }
  return { moves, positions };
}

// Your lines that go this way: { own, ready }, or null. `own` counts the lines in which you play
// the move, `ready` the ones of the other side that meet it, each as { total, learned }.
function linesThrough(idx, fen, m) {
  const count = (set) => (set ? { total: set.size, learned: [...set].filter((l) => l.learned).length } : null);
  const own = count(idx.moves.get(`${m.color}${positionId(fen)}${m.from}${m.to}${m.promotion || ''}`));
  const ready = count(idx.positions.get(`${m.color === 'w' ? 'b' : 'w'}${positionId(m.after)}`));
  return own || ready ? { own, ready } : null;
}
