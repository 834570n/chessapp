// Pawn promotion: detect it, and ask which piece to promote to.
import { Chess } from 'chess.js';
import { h } from './ui.js';

export function isPromotion(fen, from, to) {
  const piece = new Chess(fen).get(from);
  if (!piece || piece.type !== 'p') return false;
  return to[1] === (piece.color === 'w' ? '8' : '1');
}

const PIECES = [['q', '♛', 'Queen'], ['r', '♜', 'Rook'], ['b', '♝', 'Bishop'], ['n', '♞', 'Knight']];

// Resolves to 'q' | 'r' | 'b' | 'n', or null when the player cancels.
export function pickPromotion(color) {
  return new Promise((resolve) => {
    const done = (v) => { overlay.remove(); window.removeEventListener('keydown', onKey); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') done(null); };
    const overlay = h('div', { class: 'promo-overlay', onclick: (e) => { if (e.target === overlay) done(null); } },
      h('div', { class: `promo-box ${color}` },
        h('div', { class: 'muted small' }, 'Promote to'),
        h('div', { class: 'promo-row' }, ...PIECES.map(([p, icon, label]) =>
          h('button', { class: 'promo-btn', title: label, 'aria-label': label, onclick: () => done(p) }, icon)))));
    window.addEventListener('keydown', onKey);
    document.body.append(overlay);
    overlay.querySelector('.promo-btn').focus();
  });
}
