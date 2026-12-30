// Practice games: play one of your openings against the app. The opponent answers from the
// lines in your chapters, leaves them now and then as real opponents do, and then plays on
// with an engine weakened to about club-beginner strength.
import { Chess } from 'chess.js';
import { parseGame, walkTree, fenKey, treeFromMoves, toPgn } from './pgn.js';

// depth: how far the engine looks. spread: how much worse a move may be and still be picked
// now and then, in pawns. slip: how often it picks much more loosely. stray: how often it
// leaves your lines.
export const LEVELS = [
  { id: 'gentle', name: 'Gentle', note: 'Makes mistakes often', depth: 1, spread: 2.2, slip: 0.3, stray: 0.2 },
  { id: 'even', name: 'Medium', note: 'Misses tactics now and then', depth: 1, spread: 1.3, slip: 0.22, stray: 0.14 },
  { id: 'tough', name: 'Tough', note: 'Punishes most mistakes', depth: 2, spread: 0.8, slip: 0.12, stray: 0.08 },
];
export const level = (id) => LEVELS.find((l) => l.id === id) || LEVELS[1];

const FIRST_STRAY_PLY = 5; // by then the opening is on the board

// The opponent's moves in these chapters: position -> [{uci, san, weight}], main lines heavier.
export function opponentBook(chapters, myColor) {
  const theirs = myColor === 'white' ? 'b' : 'w';
  const book = new Map();
  for (const ch of chapters) {
    walkTree(parseGame(ch.pgn).root, (n) => {
      if (!n.children.length || n.fen.split(' ')[1] !== theirs) return;
      const key = fenKey(n.fen);
      if (!book.has(key)) book.set(key, []);
      const moves = book.get(key);
      n.children.forEach((c, i) => {
        const known = moves.find((m) => m.uci === c.uci);
        const weight = i ? 1 : 3;
        if (known) known.weight += weight; else moves.push({ uci: c.uci, san: c.san, weight });
      });
    });
  }
  return book;
}

function pick(items, weightOf, random) {
  const total = items.reduce((n, x) => n + weightOf(x), 0);
  let r = random() * total;
  for (const x of items) { r -= weightOf(x); if (r <= 0) return x; }
  return items.at(-1);
}

// A move for the side to move from engine `lines` ([{score, pv}], scores from White's side in
// pawns): good moves often, worse ones less often. A forced mate for it counts as the best move.
export function weakMove(lines, fen, lv, random = Math.random) {
  const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
  const options = lines.filter((l) => l.pv?.length).map((l) => ({ uci: l.pv[0], value: Math.max(-15, Math.min(15, sign * l.score)) }));
  if (!options.length) return null;
  const best = Math.max(...options.map((o) => o.value));
  const spread = lv.spread * (random() < lv.slip ? 3 : 1);
  return pick(options, (o) => Math.exp(-(best - o.value) / spread), random).uci;
}

// The opponent's next move: {uci, strayed}. `strayed`: your lines had moves for the opponent
// here and this is another one. analyse(fen, {depth, multipv}) gives engine lines.
export async function opponentMove({ fen, ply, book, lv, analyse, random = Math.random }) {
  const known = book.get(fenKey(fen)) || [];
  const stray = known.length && ply >= FIRST_STRAY_PLY && random() < lv.stray;
  if (known.length && !stray) return { uci: pick(known, (m) => m.weight, random).uci, strayed: false };
  let lines = await analyse(fen, { depth: lv.depth, multipv: 14 });
  if (stray) {
    const others = lines.filter((l) => !known.some((m) => m.uci === l.pv?.[0]));
    if (others.length) lines = others;
  }
  const uci = weakMove(lines, fen, lv, random) || known[0]?.uci || firstLegal(fen);
  return { uci, strayed: known.length > 0 && !known.some((m) => m.uci === uci) };
}

function firstLegal(fen) {
  const m = new Chess(fen).moves({ verbose: true })[0];
  return m.from + m.to + (m.promotion || '');
}

// How a finished position ends: {result, reason} or null while the game goes on.
export function gameEnd(chess) {
  if (chess.isCheckmate()) return { result: chess.turn() === 'w' ? '0-1' : '1-0', reason: 'checkmate' };
  if (chess.isStalemate()) return { result: '1/2-1/2', reason: 'stalemate' };
  if (chess.isInsufficientMaterial()) return { result: '1/2-1/2', reason: 'not enough pieces to win' };
  if (chess.isThreefoldRepetition()) return { result: '1/2-1/2', reason: 'the same position three times' };
  if (chess.isDraw()) return { result: '1/2-1/2', reason: 'fifty moves without progress' };
  return null;
}

// A practice game as a record for My Games, where it can be reviewed like any other.
// `ladder`: the opponent's rating, for a game on the ladder (ladder.js).
export function practiceRecord({ sans, myColor, result, opening, levelName, ladder = null, now = Date.now() }) {
  const score = result === '1/2-1/2' ? 0.5 : (result === '1-0') === (myColor === 'white') ? 1 : 0;
  const opponent = ladder ? `Computer (${ladder})` : `Practice opponent (${levelName})`;
  const white = myColor === 'white' ? 'You' : opponent;
  const black = myColor === 'black' ? 'You' : opponent;
  const headers = { Event: `Practice: ${opening}`, White: white, Black: black, Result: result };
  return {
    id: `practice-${now}`, source: 'practice', pgn: toPgn(headers, treeFromMoves(sans)),
    white, black, myColor, score, myResult: score === 1 ? 'won' : score ? 'drawn' : 'lost',
    timeClass: 'practice', endTime: now, eco: opening, deviation: null, analysis: null, ...(ladder ? { ladder } : {}),
  };
}
