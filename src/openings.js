// Opening names (ECO code + name) from the Lichess chess-openings dataset (CC0),
// built into public/data/openings.json by scripts/build-openings.mjs.
import { fenKey } from './pgn.js';

let indexPromise = null;
export function loadOpenings() {
  if (!indexPromise) {
    indexPromise = fetch('data/openings.json').then((r) => r.json()).catch(() => {
      indexPromise = null;
      return {};
    });
  }
  return indexPromise;
}

// `nodes` is the path from the start to the current position. Returns the name of the
// current position, or of the last named position on the way there (exact: false).
export function openingAt(index, nodes) {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const hit = index[fenKey(nodes[i].fen)];
    if (hit) return { eco: hit[0], name: hit[1], exact: i === nodes.length - 1 };
  }
  return null;
}
