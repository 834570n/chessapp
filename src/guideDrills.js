// Turns opening guides into drills: which of a guide's positions the repertoire already
// drills, which moves would have to be added, and where the guide disagrees with it.
import { fenKey, parseGame, mergeLine, treeFromMoves, toPgn } from './pgn.js';
import { allChapters, getChapter, putChapter } from './db.js';
import { repertoireIndex, chapterKind } from './repertoire.js';
import { syncSrsFromChapters } from './srs.js';

// Model games are for playing through, and lines marked [Drill "no"] show a mistake by the
// side you play.
export const canDrill = (line) => line.drill && line.group !== 'Model games';

// Pure: {keys, missing, conflicts}
//   keys       positions of yours the lines cover (drill cards are stored under these)
//   missing    lines with a move of yours the repertoire doesn't have yet
//   conflicts  [{san, expected}] where the repertoire plays something else. The line is left
//              out from there on: two answers to one position would both count as right.
export function planDrills(guide, lines, idx) {
  const mine = guide.side[0];
  const keys = new Set();
  const missing = [];
  const conflicts = new Map();
  for (const line of lines.filter(canDrill)) {
    let adds = false;
    let usable = line.steps.length;
    for (let i = 0; i + 1 < line.steps.length; i++) {
      const step = line.steps[i];
      const next = line.steps[i + 1];
      if (step.fen.split(' ')[1] !== mine) continue;
      const key = fenKey(step.fen);
      const known = idx.get(key);
      const moves = known && !known.leaf ? known.moves : null;
      if (moves && !moves.has(next.uci)) {
        conflicts.set(key, { san: next.san, expected: [...moves.values()] });
        usable = i + 1;
        break;
      }
      if (!moves) adds = true;
      keys.add(key);
    }
    if (adds) missing.push({ line, sans: line.steps.slice(1, usable).map((s) => s.san) });
  }
  return { keys: [...keys], missing, conflicts: [...conflicts.values()] };
}

export const guideChapterId = (guide) => `u-${guide.side}-guide-${guide.id}`;

// Adds what is missing to a chapter of its own and returns the plan, ready to drill.
export async function prepareGuideDrill(guide, lines = guide.lines) {
  const plan = planDrills(guide, lines, await repertoireIndex(guide.side));
  if (plan.missing.length) {
    const id = guideChapterId(guide);
    const name = `Guide: ${guide.name}`;
    const headers = { Event: name, Result: '*', Orientation: guide.side, Section: guide.section };
    const old = await getChapter(id);
    const game = old ? parseGame(old.pgn) : { headers, root: treeFromMoves([]) };
    for (const { sans } of plan.missing) mergeLine(game.root, treeFromMoves(sans));
    await putChapter({
      ...(old || { id, set: guide.side, name, orientation: guide.side, kind: chapterKind(guide.side, name), order: (await allChapters()).length, headers: { Event: name, Result: '*', Section: guide.section } }),
      pgn: toPgn(game.headers, game.root), updated: Date.now(),
    });
  }
  await syncSrsFromChapters();
  return plan;
}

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
