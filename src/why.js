// Asks the engine why a move is not the answer. Null if it can't say, or was stopped by a newer
// question from the same `owner`.
import { Chess } from 'chess.js';
import { engine } from './engine.js';
import { getSetting } from './db.js';
import { explainWrongMove } from './review.js';

export async function whyWrong(fen, mv, owner = 'drill') {
  try {
    await engine.start(await getSetting('engineKind', 'lite'), await getSetting('bridgeUrl', 'ws://localhost:8765'));
    const after = new Chess(fen);
    after.move(mv.san);
    if (after.isGameOver()) return null;
    const [before] = await engine.analyse(fen, { depth: 13, owner });
    if (!before) return null;
    const [reply] = await engine.analyse(after.fen(), { depth: 13, owner });
    return reply ? explainWrongMove(fen, { san: mv.san, uci: mv.from + mv.to + (mv.promotion || '') }, before, reply) : null;
  } catch (e) { return null; }
}
