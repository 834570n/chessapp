// Chess words that explain themselves when tapped, with a small board where it helps.
import { Chessground } from './chessboard.js';
import { h } from './ui.js';
import { mainline, treeFromMoves } from './pgn.js';

export const TERMS = [
  { words: ['tempo', 'tempi', 'tempos'], text: 'One move. You gain a tempo when your opponent has to spend a move on something you attacked.', moves: 'e4 d5 exd5 Qxd5 Nc3', shapes: [['c3', 'd5', 'green']] },
  { words: ['fianchetto', 'fianchettoed'], text: 'A bishop developed to b2, g2, b7 or g7, where it controls the longest diagonal.', moves: 'd4 Nf6 c4 g6 Nc3 Bg7', shapes: [['g7', 'd4', 'green']], side: 'black' },
  { words: ['pin', 'pins', 'pinned'], text: 'A piece is pinned when moving it would expose something more valuable behind it.', moves: 'e4 e5 Nf3 d6 Bc4 Bg4', shapes: [['g4', 'd1', 'red']] },
  { words: ['fork', 'forks'], text: 'One piece attacks two things at once.', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 h6 Nxf7', shapes: [['f7', 'd8', 'green'], ['f7', 'h8', 'green']] },
  { words: ['pawn break', 'break', 'breaks'], text: 'A pawn move that attacks an enemy pawn, to open lines or win space.', moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5', shapes: [['e5', 'd4', 'green']], side: 'black' },
  { words: ['gambit'], text: 'Giving up a pawn (or more) in the opening to get ahead in development.', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4', shapes: [['b4', 'c5', 'green']] },
  { words: ['discovered check'], text: 'A piece moves out of the way, and the piece behind it gives check.', moves: 'e4 e5 Nf3 Nf6 Nxe5 Nxe4 Qe2 Nf6 Nc6+', shapes: [['e2', 'e8', 'green'], ['c6', 'd8', 'green']] },
  { words: ['pawn chain', 'chain'], text: 'Pawns that protect each other along a diagonal. The one at the bottom, the base, is the weak point.', moves: 'e4 e6 d4 d5 e5', shapes: [['d4', null, 'yellow'], ['e5', null, 'yellow']] },
  { words: ['isolated pawn', 'isolated d-pawn', 'isolated'], text: 'A pawn with no friendly pawn on the files next to it, so only pieces can protect it.' },
  { words: ['half-open', 'half-open file'], text: 'A file where only one side still has a pawn. The other side can use it for a rook.' },
  { words: ['open file', 'open files'], text: 'A column with no pawns on it. Rooks belong there.' },
  { words: ['kingside', 'king’s side'], text: 'The e, f, g and h columns: the half of the board where the kings start.' },
  { words: ['queenside', 'queen’s side'], text: 'The a, b, c and d columns: the half of the board where the queens start.' },
  { words: ['transpose', 'transposes'], text: 'To reach a known position through a different order of moves.' },
];

const byWord = new Map(TERMS.flatMap((t) => t.words.map((w) => [w, t])));
// "Breaks the pin" is the everyday verb, not the chess term.
const VERB = '(?<!breaks?(?=\\s+(?:the|an?|up|out|open|down|through|into|this|that|your|its|every|any|both|White|Black)\\b))';
const PATTERN = new RegExp(`(?<![\\p{L}-])(${[...byWord.keys()].sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}-])${VERB}`, 'giu');

// Text split into plain strings and {word, term}. Each term is marked once.
export function splitTerms(text) {
  const out = [];
  const used = new Set();
  let at = 0;
  for (const m of text.matchAll(PATTERN)) {
    const term = byWord.get(m[0].toLowerCase());
    if (used.has(term)) continue;
    used.add(term);
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push({ word: m[0], term });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

// The same text as nodes, with each term as a button.
export function richText(text) {
  return splitTerms(text || '').map((p) => (typeof p === 'string' ? p
    : h('button', { class: 'term', type: 'button', onclick: (e) => { e.stopPropagation(); showTerm(p); } }, p.word)));
}

// A small window over the page, closed by its button, a tap beside it or Escape.
function openSheet(name, ...inside) {
  document.querySelector('.term-sheet')?.remove();
  const opener = document.activeElement;
  const close = () => { sheet.remove(); document.removeEventListener('keydown', onKey); opener?.focus?.(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const button = h('button', { class: 'btn small', onclick: close }, 'Close');
  const sheet = h('div', { class: 'term-sheet', onclick: (e) => { if (e.target === sheet) close(); } },
    h('div', { class: 'term-box', role: 'dialog', 'aria-modal': 'true', 'aria-label': name }, h('h3', {}, name), ...inside, h('div', { class: 'btnrow' }, button)));
  document.body.append(sheet);
  document.addEventListener('keydown', onKey);
  button.focus();
}

function showTerm({ word, term }) {
  const board = term.moves ? h('div', { class: 'plan-board' }) : '';
  openSheet(word[0].toUpperCase() + word.slice(1), h('p', {}, term.text), board);
  if (board) {
    const end = mainline(treeFromMoves(term.moves.split(' '))).at(-1);
    Chessground(board, { fen: end.fen, orientation: term.side || 'white', viewOnly: true, coordinates: false, lastMove: [end.uci.slice(0, 2), end.uci.slice(2, 4)],
      drawable: { enabled: false, autoShapes: term.shapes.map(([orig, dest, brush]) => ({ orig, dest: dest || undefined, brush })) } });
  }
}

// How moves are written. The app uses this everywhere, from the names of openings on.
const NOTATION = [
  ['e4', 'A pawn goes to e4. Pawns have no letter.'],
  ['Nf3', 'The knight goes to f3. N is the knight, B bishop, R rook, Q queen, K king.'],
  ['Bxe5', 'The bishop takes on e5. The x means takes.'],
  ['exd5', 'The pawn from the e-file takes on d5.'],
  ['O-O', 'Castles kingside. O-O-O is queenside.'],
  ['+ and #', 'Check, and checkmate.'],
  ['3.Bc4', 'White’s third move.'],
  ['3...h6', 'Black’s third move. The dots stand for White’s.'],
];
// The button that explains it.
export const notationHelp = () => h('button', { class: 'term notation-help', type: 'button', onclick: () => openSheet('How to read moves',
  h('p', {}, 'Each square has a name: a letter from a to h, then a number from 1 to 8. You find them along the edges of the board.'),
  h('dl', { class: 'notation' }, ...NOTATION.flatMap(([move, text]) => [h('dt', {}, move), h('dd', {}, text)]))) }, 'How to read moves');
