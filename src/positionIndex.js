// Where else a position occurs: every chapter (repertoire, plans, model games, fundamentals)
// indexed by position, so a board can say "this position is also in …" and flag
// transpositions (the same position reached by a different move order).
import { allChapters } from './db.js';
import { parseGame, walkTree, fenKey } from './pgn.js';

const MIN_PLY = 6; // the first moves are in almost every chapter of a colour: not worth listing

// Pure: chapters in, Map(fenKey -> [{id, name, set, kind, path}]) out (one entry per chapter,
// the first way that chapter reaches the position).
export function buildPositionIndex(chapters) {
  const idx = new Map();
  for (const ch of chapters) {
    if (ch.set === 'library') continue; // games have their own "games with this position" list
    let root;
    try { root = parseGame(ch.pgn).root; } catch (e) { continue; }
    const seen = new Set();
    walkTree(root, (n) => {
      if (n.ply < MIN_PLY) return;
      const k = fenKey(n.fen);
      if (seen.has(k)) return;
      seen.add(k);
      const path = [];
      for (let x = n; x.parent; x = x.parent) path.unshift(x.uci);
      if (!idx.has(k)) idx.set(k, []);
      idx.get(k).push({ id: ch.id, name: ch.name, set: ch.set, kind: ch.kind, path: path.join(' ') });
    });
  }
  return idx;
}

let cached = null;
let signature = '';
export async function loadPositionIndex() {
  const chapters = (await allChapters()).filter((c) => c.set !== 'library');
  const sig = chapters.map((c) => `${c.id}:${c.updated || 0}`).join('|');
  if (!cached || sig !== signature) { cached = buildPositionIndex(chapters); signature = sig; }
  return cached;
}

// Other chapters with this position; `transposition` when they get there by other moves.
export function alsoIn(idx, fen, path, exceptId) {
  const list = idx.get(fenKey(fen)) || [];
  return list.filter((e) => e.id !== exceptId).map((e) => ({ ...e, transposition: e.path !== path }));
}
