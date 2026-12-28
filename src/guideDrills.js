// What the drills take from the opening guides.
import { fenKey } from './pgn.js';

// Model games are for playing through, and lines marked [Drill "no"] show a mistake by the
// side you play.
export const canDrill = (line) => line.drill && line.group !== 'Model games';

// Explanations from every guide by the position they describe: key -> {text, shapes}. Several
// guides can explain one position: the guide `first` wins, then those written for `side`.
export function guideNotes(guides, { side = null, first = null } = {}) {
  const out = new Map();
  const rank = (g) => (g.id === first ? 0 : g.side === side ? 1 : 2);
  for (const g of [...guides].sort((a, b) => rank(a) - rank(b))) {
    for (const l of g.lines) for (const s of l.steps) if (s.text && !out.has(fenKey(s.fen))) out.set(fenKey(s.fen), { text: s.text, shapes: s.shapes });
  }
  return out;
}
