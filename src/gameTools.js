// What a game on the board offers besides moving: the pieces taken, looking back, and trying out moves.
import { Chess } from 'chess.js';

const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const ROLES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
const ORDER = Object.keys(WORTH);

// The game after the first `n` of these moves.
export function positionAt(sans, n = sans.length) {
  const chess = new Chess();
  for (const san of sans.slice(0, n)) chess.move(san);
  return chess;
}

// What each side has taken, pawns first, and how many points White is ahead on the board (so a promotion counts).
export function taken(chess) {
  const out = { white: [], black: [] };
  for (const m of chess.history({ verbose: true })) if (m.captured) out[m.color === 'w' ? 'white' : 'black'].push(m.captured);
  for (const side of ['white', 'black']) out[side] = out[side].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((p) => ROLES[p]);
  out.lead = chess.board().flat().reduce((n, p) => n + (p ? (WORTH[p.type] || 0) * (p.color === 'w' ? 1 : -1) : 0), 0);
  return out;
}

// A move tried after the first `at` moves of `line`. One that is already next keeps what follows it.
export const withTry = (line, at, san) => ({ line: line[at] === san ? line : [...line.slice(0, at), san], at: at + 1 });

// From which move on `line` is no longer the game.
export function leavesAt(line, sans) {
  const i = line.findIndex((san, n) => san !== sans[n]);
  return i < 0 ? line.length : i;
}

// "3. Bc4" or "3… Bc5", for the last of the first `n` moves.
export const moveName = (line, n) => `${Math.ceil(n / 2)}${n % 2 ? '.' : '…'} ${line[n - 1]}`;
