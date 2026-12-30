// Visual position editor: place pieces on a board, pick side to move and castling, get a FEN.
import { Chessground } from './chessboard.js';
import { Chess } from 'chess.js';
import { h, clear, toast } from './ui.js';
import { pieceButton } from './themes/index.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';

// Placement field -> Map(square -> piece letter)
function squares(placement) {
  const map = new Map();
  placement.split('/').forEach((row, i) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { file += Number(ch); continue; }
      map.set(`${'abcdefgh'[file]}${8 - i}`, ch);
      file++;
    }
  });
  return map;
}

// Castling rights whose king and rook are still on their home squares.
export function possibleCastling(placement) {
  const sq = squares(placement);
  let out = '';
  if (sq.get('e1') === 'K' && sq.get('h1') === 'R') out += 'K';
  if (sq.get('e1') === 'K' && sq.get('a1') === 'R') out += 'Q';
  if (sq.get('e8') === 'k' && sq.get('h8') === 'r') out += 'k';
  if (sq.get('e8') === 'k' && sq.get('a8') === 'r') out += 'q';
  return out;
}

// Full FEN from a placement, side to move ('w'|'b') and wanted castling rights.
// Throws with a readable message when the position can't occur in a game.
export function buildFen(placement, turn, castling) {
  const sq = squares(placement);
  const pieces = [...sq.values()];
  if (pieces.filter((p) => p === 'K').length !== 1 || pieces.filter((p) => p === 'k').length !== 1) {
    throw new Error('Each side needs exactly one king');
  }
  for (const [s, p] of sq) if ((p === 'P' || p === 'p') && (s[1] === '1' || s[1] === '8')) throw new Error('A pawn cannot stand on the first or last rank');
  const allowed = possibleCastling(placement);
  const rights = [...'KQkq'].filter((c) => castling.includes(c) && allowed.includes(c)).join('') || '-';
  const fen = `${placement} ${turn} ${rights} - 0 1`;
  const other = `${placement} ${turn === 'w' ? 'b' : 'w'} ${rights} - 0 1`;
  try {
    if (new Chess(other).inCheck()) throw new Error('The side not to move is in check');
    new Chess(fen);
  } catch (e) {
    throw new Error(/check/i.test(e.message) ? e.message : `Not a legal position: ${e.message}`);
  }
  return fen;
}

const ROLES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
const HAND = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block;margin:auto"><path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/></svg>';

// Opens the editor in `container`. onDone(fen) when the player confirms; onCancel() otherwise.
export function openPositionEditor(container, { fen = `${START} w KQkq - 0 1`, onDone, onCancel }) {
  let tool = 'move';
  let turn = fen.split(' ')[1] || 'w';
  let orientation = 'white';
  const castle = new Set((fen.split(' ')[2] || '').replace('-', ''));
  const host = h('div', { class: 'cg-board-host' });
  const fenOut = h('input', { class: 'input small-input', readonly: true });
  const toolBtns = new Map();
  const addTool = (id, make) => {
    const b = make(() => { tool = id; for (const [k, x] of toolBtns) x.classList.toggle('on', k === id); });
    toolBtns.set(id, b);
    return b;
  };
  const toolBtn = (id, label, title, cls = '') => addTool(id, (onclick) => h('button', { class: `tool-btn ${cls}`, title, 'aria-label': title, onclick }, label));
  const palette = (color) => h('div', { class: 'tool-row' }, ...'kqrbnp'.split('').map((p) =>
{
    const side = color === 'w' ? 'white' : 'black';
    const title = `${color === 'w' ? 'White' : 'Black'} ${ROLES[p]}`;
    return addTool(`${color}${p}`, (onclick) => pieceButton(ROLES[p], side, { class: 'tool-btn', title, 'aria-label': title, onclick }));
  }));
  const turnSel = h('select', { class: 'select' }, h('option', { value: 'w' }, 'White to move'), h('option', { value: 'b' }, 'Black to move'));
  turnSel.value = turn;
  turnSel.addEventListener('change', () => { turn = turnSel.value; refresh(); });
  const castleBoxes = h('div', { class: 'castle-row' }, ...[['K', 'White O-O'], ['Q', 'White O-O-O'], ['k', 'Black O-O'], ['q', 'Black O-O-O']].map(([c, label]) => {
    const box = h('input', { type: 'checkbox', checked: castle.has(c) });
    box.addEventListener('change', () => { if (box.checked) castle.add(c); else castle.delete(c); refresh(); });
    return h('label', { class: 'small' }, box, ` ${label}`);
  }));

  clear(container).append(h('div', { class: 'study-grid' },
    h('div', { class: 'board-col' }, h('div', { class: 'cg-wrap-outer' }, host)),
    h('div', { class: 'side-col' }, h('div', { class: 'card compact editor' },
      h('b', {}, 'Set up a position'),
      h('div', { class: 'muted small' }, 'Pick a piece and tap squares to place it, or the eraser to remove. With the arrows you can drag pieces; drag one off the board to remove it.'),
      h('div', { class: 'tool-row' }, toolBtn('move', h('span', { html: HAND }), 'Move pieces', 'on'), toolBtn('erase', '⌫', 'Eraser')),
      palette('w'), palette('b'),
      turnSel, castleBoxes, fenOut,
      h('div', { class: 'btnrow' },
        h('button', { class: 'btn small', onclick: () => { cg.set({ fen: START }); castle.clear(); 'KQkq'.split('').forEach((c) => castle.add(c)); syncBoxes(); refresh(); } }, 'Start position'),
        h('button', { class: 'btn small', onclick: () => { cg.set({ fen: '8/8/8/8/8/8/8/8' }); refresh(); } }, 'Clear board'),
        h('button', { class: 'btn small', onclick: () => { orientation = orientation === 'white' ? 'black' : 'white'; cg.set({ orientation }); } }, 'Flip')),
      h('div', { class: 'btnrow' },
        h('button', { class: 'btn accent', onclick: () => {
          try { onDone(buildFen(cg.getFen(), turn, [...castle].join(''))); } catch (e) { toast(e.message, 4000); }
        } }, 'Done'),
        h('button', { class: 'btn', 'data-back': true, onclick: () => onCancel() }, 'Cancel'))))));

  const cg = Chessground(host, {
    fen: fen.split(' ')[0],
    orientation,
    coordinates: true,
    movable: { free: true, color: 'both', showDests: false },
    draggable: { deleteOnDropOff: true },
    premovable: { enabled: false },
    highlight: { lastMove: false },
    animation: { duration: 100 },
    events: {
      change: () => refresh(),
      select: (key) => {
        if (tool === 'move') return;
        const piece = tool === 'erase' ? undefined : { role: ROLES[tool[1]], color: tool[0] === 'w' ? 'white' : 'black' };
        cg.setPieces(new Map([[key, piece]]));
        cg.selectSquare(null);
        refresh();
      },
    },
  });

  function syncBoxes() {
    castleBoxes.querySelectorAll('input').forEach((b, i) => { b.checked = castle.has('KQkq'[i]); });
  }
  function refresh() {
    try { fenOut.value = buildFen(cg.getFen(), turn, [...castle].join('')); fenOut.classList.remove('bad'); }
    catch (e) { fenOut.value = e.message; fenOut.classList.add('bad'); }
  }
  refresh();
  return { destroy() { cg.destroy(); } };
}
