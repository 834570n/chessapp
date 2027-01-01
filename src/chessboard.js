// Every board of the app is made here, not with chessground directly.
//
// Chessground draws a turned board anew, but a redraw that was already waiting still goes to the old
// drawing, and is then remembered as done. Marks of the last position (a ✓, an arrow) stayed on the
// new board, or the new ones never came. So after a turn the marks are drawn once more, behind that redraw.
//
// A board also starts on a whole pixel of the page. Between two pixels, Safari rounds the board and the marks on its
// squares differently, and a mark sits a hair beside its square. Its size is whole too: see cg-container in style.css.
import { Chessground as create } from 'chessground';

const boards = new Map(); // the box of each board → its chessground state, and whether it has been on the page
function place(wrap, state) {
  const { container } = state.dom.elements;
  const box = wrap.getBoundingClientRect();
  const size = getComputedStyle(container).width;
  if (!box.width || !container) return;
  const start = (from, room, scrolled) => { const at = from + scrolled; return `${Math.round(at + (room - parseFloat(size)) / 2) - at}px`; };
  const left = start(box.left, box.width, window.scrollX); const top = start(box.top, box.height, window.scrollY);
  // What lies over the board (a cover, a ring on a square) takes its place and size from here, not from the box.
  const tell = () => { for (const [name, value] of [['x', left], ['y', top], ['size', size]]) wrap.parentElement?.style.setProperty(`--board-${name}`, value); };
  if (container.style.left === left && container.style.top === top) { if (wrap.parentElement?.style.getPropertyValue('--board-size') !== size) tell(); return; }
  Object.assign(container.style, { left, top, right: 'auto', bottom: 'auto', margin: '0' });
  tell();
  state.dom.bounds.clear();
}
// Boards move when they change size, and when what is above them does: other text, or its font arriving.
const placeAll = () => {
  for (const [wrap, board] of boards) {
    if (wrap.isConnected) { board.shown = true; place(wrap, board.state); } else if (board.shown) { moved.unobserve(wrap); boards.delete(wrap); }
  }
};
const moved = typeof ResizeObserver === 'undefined' ? { observe() {}, unobserve() {} } : new ResizeObserver(placeAll);
let waiting = false;
const placeSoon = () => { if (waiting || !boards.size) return; waiting = true; requestAnimationFrame(() => { waiting = false; placeAll(); }); };
const inBoard = ({ target }) => (target.nodeType === 1 ? target : target.parentElement)?.closest('cg-container');
let watching = false;
function watchPage() {
  if (watching) return;
  watching = true;
  new MutationObserver((changes) => { if (!changes.every(inBoard)) placeSoon(); })
    .observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'data-theme', 'hidden'] });
  document.fonts?.addEventListener?.('loadingdone', placeSoon);
}

export function Chessground(host, config) {
  const cg = create(host, config);
  const { state, set, toggleOrientation, redrawAll } = cg;
  boards.set(host, { state, shown: false });
  moved.observe(host);
  watchPage();
  const redrawMarks = () => requestAnimationFrame(() => {
    if (state.dom.destroyed) return;
    state.drawable.prevSvgHash = null;
    state.dom.redrawNow();
    place(host, state); // a turned board is a new element
  });
  cg.set = (next) => {
    const turned = next.orientation && next.orientation !== state.orientation;
    set(next);
    if (turned) redrawMarks(); else requestAnimationFrame(() => { if (!state.dom.destroyed) place(host, state); });
  };
  cg.toggleOrientation = () => { toggleOrientation(); redrawMarks(); };
  cg.redrawAll = () => { const s = redrawAll(); redrawMarks(); return s; };
  return cg;
}
