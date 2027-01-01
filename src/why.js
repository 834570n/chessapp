// Asks the engine why a move is not the answer. Null if it can't say, or was stopped by a newer
// question from the same `owner`.
import { Chess } from 'chess.js';
import { engine } from './engine.js';
import { getSetting } from './db.js';
import { explainWrongMove } from './review.js';
import { explainPuzzleMove } from './puzzleWhy.js';

const asMove = (mv) => ({ san: mv.san, uci: mv.from + mv.to + (mv.promotion || '') });

// The engine's best lines before and after a move, or null.
async function look(fen, mv, owner) {
  try {
    const after = new Chess(fen);
    after.move(mv.san);
    if (after.isGameOver()) return null;
    await engine.start(await getSetting('engineKind', 'lite'), await getSetting('bridgeUrl', 'ws://localhost:8765'));
    const [before] = await engine.analyse(fen, { depth: 13, owner });
    if (!before) return null;
    const [reply] = await engine.analyse(after.fen(), { depth: 13, owner });
    return reply ? { before, reply } : null;
  } catch (e) { return null; }
}

export async function whyWrong(fen, mv, owner = 'drill') {
  const seen = await look(fen, mv, owner);
  return seen && explainWrongMove(fen, asMove(mv), seen.before, seen.reply);
}

// The same for a puzzle, whose remaining moves are `solution`. Always has an answer: without the
// engine it still says what to look for.
export async function whyWrongPuzzle(fen, mv, solution, owner) {
  const seen = await look(fen, mv, owner);
  return explainPuzzleMove(fen, asMove(mv), solution, seen?.before, seen?.reply);
}
