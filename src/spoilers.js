// Keeps explanations from giving away moves you are about to be asked for.
const PIECE = { N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' };
const bare = (san) => san.replace(/[+#?!]+$/, '');

function names(sentence, san) {
  const move = bare(san);
  if (move.startsWith('O-O')) return /\bcastl|O-O/i.test(sentence);
  if (new RegExp(`(?<![A-Za-z0-9])${move}(?![A-Za-z0-9])`).test(sentence)) return true;
  // "The knight goes to c3" says as much as "Nc3".
  return !!PIECE[move[0]] && new RegExp(`\\b${PIECE[move[0]]}\\b.*\\b${move.slice(-2)}\\b`, 'i').test(sentence);
}

// `text` without the sentences that name one of the moves `sans`.
export function withoutMoves(text, sans) {
  if (!text || !sans.length) return text || '';
  return text.split(/(?<=[.!?]['”’)]?)\s+(?=[\p{Lu}“"‘(])/u).filter((s) => !sans.some((san) => names(s, san))).join(' ');
}

// `shapes` without the arrows that show one of the moves `ucis`.
export const withoutArrows = (shapes, ucis) => shapes.filter((s) => !s.dest || !ucis.some((u) => u.startsWith(s.orig + s.dest)));
