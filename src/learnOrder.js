// The order in which the drills teach new positions: the main openings first, a line at a
// time, each to about move six before its variations; rare openings and long lines last.
import { SECTIONS } from './openingMap.js';

const CORE = [
  'twoknights', 'giuoco', 'qh5', 'kid-classical', 'london', 'evans', 'italian', 'weaksecond',
  'alapin', 'frenchadvance', 'ckadvance', 'scandinavian', 'ruy', 'scotch', 'knights',
];
const RARE = ['ponziani', 'latvian', 'elephant', 'nimzowitsch', 'kid-averbakh', 'bird', 'larsen', 'rarefirst'];
const EARLY_PLIES = 12;

const PLACE = new Map(SECTIONS.map((s, i) => [s.id, CORE.length + i]));
CORE.forEach((id, i) => PLACE.set(id, i));

// Lower comes first. Variations are left until every main line of the same kind is known.
function stage(card, sectionId) {
  const early = card.ply < EARLY_PLIES;
  if (RARE.includes(sectionId)) return early && card.trunk ? 3 : 5;
  if (!early) return 4;
  if (CORE.includes(sectionId)) return card.trunk ? 0 : 1;
  return 2;
}

// Compares two drill cards. `sectionOf` maps chapter ids to map sections and `orderOf` to the
// chapters' own order. With `chapterIds`, only those chapters count: a position shared with
// other openings is then placed by the opening being drilled.
export function learnOrder({ sectionOf, orderOf = new Map(), chapterIds = null }) {
  const memo = new Map();
  const rank = (card) => {
    if (memo.has(card)) return memo.get(card);
    const ids = (card.chapterIds || [card.chapterId]).filter((id) => !chapterIds || chapterIds.includes(id));
    const ranks = ids.map((id) => {
      const s = sectionOf.get(id);
      return [stage(card, s), PLACE.get(s) ?? PLACE.size + CORE.length, orderOf.get(id) ?? 0];
    });
    const best = ranks.sort(compare)[0] || [6, 0, 0];
    memo.set(card, [...best, card.seq ?? card.ply]);
    return memo.get(card);
  };
  return (a, b) => compare(rank(a), rank(b));
}

function compare(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}
