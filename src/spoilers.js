// Keeps explanations from giving away moves you may be asked for next: in this line, or in another
// one that shares the position. So a note is judged by the position it is shown on, not by the line.
// Arrows are never shown while you play from memory: nearly all of them point at a coming move.
import { Chess } from 'chess.js';

const PIECE = { knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
const bare = (san) => san.replace(/[+#?!]+$/, '');

// `text` without the sentences that name a move `side` has not played yet. `fen` is the position on
// the board and `played` the moves that led to it.
export function withoutPlans(text, { fen, side, played = [] }) {
  if (!text) return '';
  const board = new Chess(fen);
  const color = side[0];
  const done = new Set(played.map(bare));
  const rights = board.getCastlingRights(color);
  const canCastle = rights.k || rights.q;

  // A pawn of yours can still go to this empty square.
  const pawnGoes = (sq) => {
    if (board.get(sq)) return false;
    const back = color === 'w' ? -1 : 1;
    for (let rank = Number(sq[1]) + back; rank > 1 && rank < 8; rank += back) {
      const p = board.get(sq[0] + rank);
      if (p?.type === 'p' && p.color === color) return true;
    }
    return false;
  };
  const other = color === 'w' ? 'Black' : 'White';
  // "Black cannot castle in time" is about the other king.
  const theirCastling = new RegExp(`\\b${other}\\b(?:(?!\\byou|\\b${color === 'w' ? 'White' : 'Black'}\\b)[^.,;:])*?\\bcastl\\w*`, 'g');
  const tells = (s) => {
    if (canCastle && /\bcastl|O-O/i.test(s.replace(theirCastling, ''))) return true;
    for (const m of s.matchAll(/(\.\.\.|…)?(?<![A-Za-z0-9])([KQRBN][a-h1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|[a-h][1-8])(?![A-Za-z0-9])/g)) {
      if (m[1] && color === 'w') continue; // "...Ba5" is Black's
      if (m[2].length === 2 ? pawnGoes(m[2]) : !done.has(m[2])) return true;
    }
    // "The knight goes to c3" says as much as "Nc3".
    for (const m of s.matchAll(/\b(knight|bishop|rook|queen|king)s?\b[^.;]*?\b(?:to|on|via) ([a-h][1-8])\b/gi)) {
      if (board.get(m[2])?.type !== PIECE[m[1].toLowerCase()]) return true;
    }
    return false;
  };
  return text.split(/(?<=[.!?]['”’)]?)\s+(?=[\p{Lu}“"‘(]|\.\.\.|[a-h][1-8]\b)/u).filter((s) => !tells(s)).join(' ');
}
