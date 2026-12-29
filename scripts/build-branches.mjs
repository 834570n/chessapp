// Builds public/data/branches.json (see src/branches.js): the map of opening positions behind the
// Branches panel. It holds every position of the opening tables, the named lines, the lessons and
// the masters' moves around them, and for each one the usual way to get there. Any other move
// between two of these positions is a transposition.
//
//   node scripts/build-branches.mjs
//
// Run it after build-book, build-tree, build-openings or build-course. Needs nothing else.
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { fenKey } from '../src/pgn.js';
import { positionId } from '../src/lineFormat.js';
import { movesAt } from '../src/bookTree.js';
import { CHAPTERS, sansOf } from '../src/bookChapters.js';
import { TOO_MUCH } from '../src/branches.js';

const json = (name) => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8'));
const [book, tree, openings, course] = ['book', 'book-tree', 'openings', 'course'].map(json);

const nodes = new Map(); // position -> { fen, ply, in: Map(position before -> { san, weight }), cp, games }
const at = (fen, ply) => {
  const k = fenKey(fen);
  if (!nodes.has(k)) nodes.set(k, { k, fen, ply, in: new Map(), cp: null, games: movesAt(tree, fen)?.total || 0 });
  return nodes.get(k);
};
const link = (from, to, san, { lines = 0, games = 0 }) => {
  const e = to.in.get(from.k) || { san, lines: 0, games: 0 };
  e.lines += lines;
  e.games += games;
  to.in.set(from.k, e);
};

// Lines, move by move. `cps` are White's scores after each move, `end` the one after the last.
const played = new Map(); // moves so far -> position, so that shared beginnings are played once
function add(sans, { cps = [], end = null } = {}) {
  let key = '';
  let node = at(new Chess().fen(), 0);
  sans.forEach((san, i) => {
    key += ` ${san}`;
    let next = played.get(key);
    if (!next) {
      const g = new Chess(node.fen);
      g.move(san);
      next = at(g.fen(), i + 1);
      played.set(key, next);
      link(node, next, san, { lines: 1 });
    }
    next.cp = cps[i] ?? (i === sans.length - 1 ? end : null) ?? next.cp;
    node = next;
  });
}
for (const c of Object.values(book)) {
  for (const [moves, , , cps] of c.columns) add(moves.split(' '), { cps });
  for (const [, , moves, cp] of c.named) add(moves.split(' '), { end: cp });
  for (const [moves, , , , cp] of c.keys || []) add(moves.split(' '), { end: cp });
}
for (const l of course.lines) add(l.moves.split(' ').map((m) => m.replace(/\?+$/, '')), { cps: l.cp });

// The masters' moves, as far as they lead to positions the file knows more about.
for (const queue = [...nodes.values()]; queue.length;) {
  const node = queue.shift();
  for (const m of movesAt(tree, node.fen)?.moves || []) {
    const g = new Chess(node.fen);
    g.move(m.san);
    const known = nodes.has(fenKey(g.fen()));
    if (!known && !movesAt(tree, g.fen())) continue;
    const next = at(g.fen(), node.ply + 1);
    if (next.cp === null) next.cp = m.cp;
    link(node, next, m.san, { games: m.games });
    if (!known) queue.push(next);
  }
}

// Moves nobody lists that still join two known positions. One that throws away too much is left
// out: the position is known, but nobody should be led to it that way.
let joins = 0; let dropped = 0; let unknown = 0;
for (const node of nodes.values()) {
  for (const m of new Chess(node.fen).moves({ verbose: true })) {
    const next = nodes.get(fenKey(m.after));
    if (!next || next.in.has(node.k)) continue;
    if (node.cp === null || next.cp === null) { unknown++; continue; }
    const lost = (node.cp - next.cp) * (m.color === 'w' ? 1 : -1);
    if (lost > TOO_MUCH) { dropped++; continue; }
    link(node, next, m.san, {});
    joins++;
  }
}

// How many master games went this way. The database file lists only the moves played in at least
// 3% of the games; for another move that has a line of its own, assume about half of that.
const UNLISTED = 0.015;
const taken = (from, e, to) => e.games || (e.lines ? Math.min(to.games || Infinity, UNLISTED * from.games) : 0);

// The usual way to each position: the move most master games took, then the one most lines take.
const list = [...nodes.values()].sort((a, b) => a.ply - b.ply);
list.forEach((n, i) => { n.i = i; });
const chapterAt = new Map();
for (const c of CHAPTERS) for (const moves of [c.moves, ...(c.also || [])]) {
  const g = new Chess();
  for (const san of sansOf(moves)) g.move(san);
  chapterAt.set(fenKey(g.fen()), c.id);
}
const names = [...new Set(list.map((n) => openings[n.k]?.[1]).filter(Boolean))];
const nameAt = new Map(names.map((n, i) => [n, i]));
const chapters = CHAPTERS.map((c) => c.id);
const ids = list.map((n) => positionId(n.fen));
if (new Set(ids).size !== ids.length) throw new Error('Two positions share an id');

const out = { ids: ids.join(''), chapters, names, sans: [], from: [], name: [], chapter: [], cp: [], games: [], part: [], others: [] };
for (const n of list) {
  const roads = [...n.in].map(([k, e]) => { const from = nodes.get(k); return { from, san: e.san, lines: e.lines, taken: taken(from, e, n) }; })
    .sort((a, b) => b.taken - a.taken || b.lines - a.lines || b.from.games - a.from.games);
  const part = (r) => (r.from.games ? Math.round((100 * r.taken) / r.from.games) : 0);
  const [main, ...others] = roads;
  out.sans.push(main ? main.san : '');
  out.from.push(main ? main.from.i : -1);
  out.name.push(nameAt.get(openings[n.k]?.[1]) ?? -1);
  out.chapter.push(chapters.indexOf(chapterAt.get(n.k)));
  out.cp.push(n.cp);
  out.games.push(n.games);
  out.part.push(main ? part(main) : 0);
  for (const o of others) out.others.push([o.from.i, o.san, n.i, part(o)]);
}
out.sans = out.sans.join(' ');
writeFileSync('public/data/branches.json', JSON.stringify(out));
console.log(`${list.length} positions, ${out.others.length} transpositions (${joins} found by trying every move; ${dropped} left out as mistakes, ${unknown} without a score)`);
