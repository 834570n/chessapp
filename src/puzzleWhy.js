// Why a wrong try in a puzzle falls short: what the move leads to, then what the right one achieves
// (a checkmate, a rook), so the next try has something to look for. Never names the right move.
// Pure. `solution` is the rest of the puzzle's moves (UCI), starting with the right one. `before` and
// `after` are the engine's best lines around the played move; without them only the goal is given.
import { Chess } from 'chess.js';
import { describeEval, list, materialSwing, motif } from './review.js';

const NAME = { n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
const sideName = (c) => (c === 'w' ? 'White' : 'Black');
const WORTH = 0.9; // pawns: a smaller difference in material is not worth mentioning

// What a line brings `side`: {net, wins, loses}, the last two in words (after the side's move and the
// other side's reply) or null.
function outcome(fen, ucis, side) {
  const swing = materialSwing(fen, ucis, side);
  // A knight for a bishop is an even trade: leave it out, so a long exchange reads as what is left of it.
  const won = { ...swing.won }; const lost = { ...swing.lost };
  for (const [a, b] of [['n', 'b'], ['b', 'n']]) {
    const even = Math.min(won[a] || 0, lost[b] || 0);
    if (even) { won[a] -= even; lost[b] -= even; }
  }
  const trade = (a, b) => (list(b) ? `${list(a)} for ${list(b)}` : list(a));
  // A promotion is a new piece, not one taken from the other side.
  const promoted = (color, pieces) => swing.moves.find((m) => m.color === color && m.promotion && pieces[m.promotion])?.promotion;
  const mine = promoted(side, swing.won);
  const theirs = promoted(side === 'w' ? 'b' : 'w', swing.lost);
  return {
    net: swing.net,
    wins: swing.net < 1 ? null : mine ? `gets you a new ${NAME[mine]}` : `wins ${trade(won, lost)}`,
    loses: swing.net > -1 ? null : theirs ? `${swing.moves[1].promotion ? '' : 'soon '}gets a new ${NAME[theirs]}` : `you lose ${trade(lost, won)}`,
  };
}

// The moves until the solution's checkmate, or 0 if it doesn't end in one.
function mateLength(fen, solution) {
  const game = new Chess(fen);
  for (const u of solution) game.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  return game.isCheckmate() ? Math.ceil(solution.length / 2) : 0;
}

export function explainPuzzleMove(fen, played, solution, before = null, after = null) {
  const game = new Chess(fen);
  const me = game.turn();
  const them = sideName(me === 'w' ? 'b' : 'w');
  const mate = mateLength(fen, solution);
  // The engine sees past the end of the puzzle, where the win may still be on its way.
  const best = outcome(fen, before?.pv?.[0] === solution[0] ? before.pv : solution, me);
  const mateGoal = mate === 1 ? 'There is a checkmate in one move here. Look at every check.'
    : mate ? `There is a forced checkmate in ${mate} moves here. Look for moves that leave ${them} almost no choice.` : '';
  const goal = (net) => mateGoal || (best.wins && best.net > net + WORTH ? `The right move ${best.wins}.`
    : net <= -1 && best.net > net + WORTH ? 'The right move avoids that.'
      : 'Another move is stronger. Look at checks, captures and threats.');

  game.move(played.san);
  if (game.isStalemate()) return `${played.san} is stalemate: ${them} is not in check but has no legal move, so the game is a draw. ${goal(0)}`;
  if (game.isDraw()) return `After ${played.san} the game is a draw. ${goal(0)}`;
  if (!after?.pv?.length) return goal(0);

  const reply = motif(game.fen(), after.pv[0]);
  if (after.mate > 0) return `${played.san} lets ${them} ${after.mate === 1 ? `give checkmate with ${reply.san}` : `force checkmate in ${after.mate} moves, starting with ${reply.san}`}. ${mateGoal || 'The right move avoids that.'}`;
  if (after.mate < 0) return `${played.san} also forces checkmate, but ${mate && mate < 1 - after.mate ? `it takes longer. ${mateGoal}` : 'this puzzle has a different move in mind.'}`;

  const got = outcome(fen, [played.uci, ...after.pv], me);
  const answer = `${them} answers ${reply.san}`;
  const fork = /at once$/.test(reply.tactic) ? `, which ${reply.tactic},` : '';
  if (got.loses) return `After ${played.san}, ${answer}${fork} and ${got.loses}. ${goal(got.net)}`;
  if (got.wins) return `${played.san} ${got.wins}, but ${goal(got.net).replace(/^[AT]/, (c) => c.toLowerCase())}`;
  const theirs = describeEval(after.score, me === 'w' ? 'black' : 'white');
  if (['winning', 'clearly better'].includes(theirs)) return `After ${played.san}, ${answer}${fork} and is ${theirs}. ${goal(got.net)}`;
  return `${played.san} doesn’t win anything: ${answer}${fork.replace(/,$/, '')}. ${goal(got.net)}`;
}
