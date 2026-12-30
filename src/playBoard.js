// The board for every screen where the app moves too (lessons, drills, puzzles, practice games).
// Your pieces are never frozen while the other side moves: a move you make early is a pre-move. It
// is played as soon as it is your turn, if the position allows it, and dropped if not.
import { Chessground } from './chessboard.js';
import { legalDests } from './srs.js';
import { remeasureOnTouch } from './ui.js';
import { closePromotion } from './promotion.js';

// How long the other side's move is at least on the board before a pre-move answers it.
export const QUICK = 160;

const other = (side) => (side === 'white' ? 'black' : 'white');

// Pre-moving the king onto its own rook means castling; legal moves name the king's own square.
function castled(state, [from, to]) {
  const king = state.pieces.get(from);
  const rook = state.pieces.get(to);
  if (king?.role !== 'king' || rook?.role !== 'rook' || rook.color !== king.color) return [from, to];
  return [from, (to[0] > from[0] ? 'g' : 'c') + to[1]];
}

export function playBoard(host, { animation = 200, showDests = true, ...config } = {}) {
  let pending = null; // what happens next: {fn, since, timer}
  let role = null; // the piece of the pre-move
  let answer = 0; // the timer of a pre-move about to be played
  const run = () => { const { fn } = pending; pending = null; fn(); };
  const schedule = (ms) => { clearTimeout(pending.timer); pending.timer = setTimeout(run, Math.max(0, pending.since + ms - performance.now())); };
  const planned = () => cg.state.premovable.current;

  const cg = Chessground(host, {
    animation: { duration: animation }, drawable: { enabled: false }, movable: { free: false, showDests, color: undefined },
    premovable: { enabled: true, showDests, events: { set: () => {
      if (!planned()) return;
      role = cg.state.pieces.get(planned()[0])?.role;
      if (pending) schedule(QUICK);
    } } },
    ...config,
  });
  remeasureOnTouch(host, cg);

  const board = {
    ...cg,
    // Shows a position. With `onMove` it is `side`'s turn to answer: returns 'played' when a pre-move
    // does so, 'dropped' when it is not possible, else null. With `wait` the app moves next, and
    // `side` may pre-move. With neither the pieces rest.
    show(position, { side, onMove = null, wait = false } = {}) {
      const free = !!onMove || wait;
      const fresh = position.fen.split(' ')[0] !== cg.getFen(); // the board changes: let it be seen
      clearTimeout(answer);
      if (!free) cg.cancelMove();
      cg.set({
        ...position,
        // Chessground takes a pre-move only while it is not your turn, also when the app is about to play a move of yours.
        ...(free ? { turnColor: wait ? other(side) : side } : {}),
        movable: { color: free ? side : undefined, dests: onMove ? legalDests(position.fen) : new Map(), events: { after: onMove || undefined } },
      });
      const move = planned();
      if (!move) return null;
      const piece = cg.state.pieces.get(move[0]);
      if (piece?.color !== side || (role && piece.role !== role)) { cg.cancelPremove(); return onMove ? 'dropped' : null; }
      if (!onMove) return null;
      const [from, to] = castled(cg.state, move);
      if (!cg.state.movable.dests.get(from)?.includes(to)) { cg.cancelPremove(); return 'dropped'; }
      cg.state.premovable.current = [from, to];
      if (fresh) answer = setTimeout(cg.playPremove, QUICK); else cg.playPremove();
      return 'played';
    },
    // The pieces rest where they are.
    lock({ shapes } = {}) {
      clearTimeout(answer);
      cg.cancelMove();
      cg.set({ movable: { color: undefined, dests: new Map(), events: { after: undefined } }, ...(shapes ? { drawable: { autoShapes: shapes } } : {}) });
    },
    // Does `fn` after `ms`, or at once when you pre-move: you have seen enough then. Without `ms` it
    // waits for that. There is one such step at a time; a new one replaces it.
    pause(fn, ms = null) {
      board.clearPause();
      pending = { fn, since: performance.now(), timer: 0 };
      if (planned()) schedule(ms === null ? QUICK : Math.min(ms, QUICK)); else if (ms !== null) schedule(ms);
    },
    clearPause() { if (pending) clearTimeout(pending.timer); pending = null; },
    destroy() { clearTimeout(answer); board.clearPause(); closePromotion(); cg.destroy(); },
  };
  return board;
}
