// Every board of the app is made here, not with chessground directly.
//
// Chessground draws a turned board anew, but a redraw that was already waiting still goes to the old
// drawing, and is then remembered as done. Marks of the last position (a ✓, an arrow) stayed on the
// new board, or the new ones never came. So after a turn the marks are drawn once more, behind that redraw.
import { Chessground as create } from 'chessground';

export function Chessground(host, config) {
  const cg = create(host, config);
  const { state, set, toggleOrientation, redrawAll } = cg;
  const redrawMarks = () => requestAnimationFrame(() => {
    if (state.dom.destroyed) return;
    state.drawable.prevSvgHash = null;
    state.dom.redrawNow();
  });
  cg.set = (next) => {
    const turned = next.orientation && next.orientation !== state.orientation;
    set(next);
    if (turned) redrawMarks();
  };
  cg.toggleOrientation = () => { toggleOrientation(); redrawMarks(); };
  cg.redrawAll = () => { const s = redrawAll(); redrawMarks(); return s; };
  return cg;
}
