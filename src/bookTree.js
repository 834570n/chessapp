// What masters play in the positions around the opening tables, so that any line can be
// followed further than its column goes. public/data/book-tree.json is built by
// scripts/book/build-tree.mjs: { "<hash of the position>": [white, draws, black, san, games, cp, san, …] }
// with the results of all master games there and, for each common move, how often it was
// played and Stockfish's score for the position after it (White's side, centipawns).
import { fenKey } from './pgn.js';

// A short name for a position (cyrb53, in base 36). The builder checks that no two clash.
export function hash(fen) {
  const s = fenKey(fen);
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

// { total, white, draws, black (percent), moves: [{ san, games, share, cp }] }, or null.
export function movesAt(tree, fen) {
  const row = tree && tree[hash(fen)];
  if (!row) return null;
  const [w, d, b] = row;
  const total = w + d + b;
  const moves = [];
  for (let i = 3; i < row.length; i += 3) moves.push({ san: row[i], games: row[i + 1], share: Math.round((100 * row[i + 1]) / total), cp: row[i + 2] });
  const pct = (n) => Math.round((100 * n) / total);
  return { total, white: pct(w), draws: pct(d), black: pct(b), moves };
}
