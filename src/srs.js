// Spaced repetition for repertoire positions (SM-2 style).
import { Chess } from 'chess.js';
import { parseGame, fenKey, walkTree } from './pgn.js';
import { allSrs, putSrs, allChapters } from './db.js';

const DAY = 24 * 3600 * 1000;

// Build the list of drillable positions from repertoire chapters:
// every node where it's the repertoire side to move and a move is given.
export function drillPositions(chapter) {
  const { root } = parseGame(chapter.pgn);
  const color = chapter.orientation === 'black' ? 'b' : 'w';
  const out = [];
  walkTree(root, (n) => {
    if (!n.children.length) return;
    const stm = n.fen.split(' ')[1];
    if (stm !== color) return;
    const main = n.children[0];
    out.push({
      key: fenKey(n.fen),
      fen: n.fen,
      uci: main.uci,
      san: main.san,
      comment: main.comment || '',
      prevSan: n.san,
      prevUci: n.uci,
      ply: n.ply,
      chapterId: chapter.id,
      chapterName: chapter.name,
      color: chapter.orientation,
    });
  });
  return out;
}

export async function syncSrsFromChapters() {
  const chapters = (await allChapters()).filter((c) => c.kind === 'repertoire');
  const existing = new Map((await allSrs()).map((r) => [r.key, r]));
  let added = 0;
  for (const ch of chapters) {
    for (const p of drillPositions(ch)) {
      const ex = existing.get(p.key);
      if (!ex) {
        await putSrs({ ...p, due: Date.now(), interval: 0, ease: 2.5, reps: 0, lapses: 0, seen: false });
        existing.set(p.key, true);
        added++;
      } else if (ex.uci !== p.uci || ex.chapterId !== p.chapterId) {
        // repertoire move changed: keep schedule, update the expected move
        await putSrs({ ...ex, ...p });
      }
    }
  }
  return added;
}

export async function dueCards({ chapterIds = null, color = null, limit = 30, includeNew = 10 } = {}) {
  const now = Date.now();
  let cards = await allSrs();
  if (chapterIds && chapterIds.length) cards = cards.filter((c) => chapterIds.includes(c.chapterId));
  if (color) cards = cards.filter((c) => c.color === color);
  const due = cards.filter((c) => c.seen && c.due <= now).sort((a, b) => a.due - b.due);
  const fresh = cards.filter((c) => !c.seen).sort((a, b) => a.ply - b.ply).slice(0, includeNew);
  return [...due, ...fresh].slice(0, limit);
}

export async function srsStats() {
  const now = Date.now();
  const cards = await allSrs();
  return {
    total: cards.length,
    learned: cards.filter((c) => c.seen).length,
    due: cards.filter((c) => c.seen && c.due <= now).length,
    fresh: cards.filter((c) => !c.seen).length,
  };
}

// grade: 'again' (wrong), 'hard', 'good', 'easy'
export async function grade(card, g) {
  const c = { ...card, seen: true };
  if (g === 'again') {
    c.lapses = (c.lapses || 0) + 1;
    c.reps = 0;
    c.interval = 0;
    c.ease = Math.max(1.3, c.ease - 0.2);
    c.due = Date.now() + 10 * 60 * 1000; // see it again in 10 minutes
  } else {
    const q = g === 'hard' ? 3 : g === 'good' ? 4 : 5;
    c.ease = Math.max(1.3, c.ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
    c.reps = (c.reps || 0) + 1;
    if (c.reps === 1) c.interval = g === 'easy' ? 3 : 1;
    else if (c.reps === 2) c.interval = g === 'easy' ? 7 : 4;
    else c.interval = Math.round(c.interval * c.ease * (g === 'hard' ? 0.8 : g === 'easy' ? 1.3 : 1));
    c.due = Date.now() + c.interval * DAY;
  }
  c.lastReview = Date.now();
  await putSrs(c);
  return c;
}

// Mark a position as due now (used when a game shows you went wrong there).
export async function makeDueNow(key) {
  const cards = await allSrs();
  const c = cards.find((x) => x.key === key);
  if (!c) return false;
  await putSrs({ ...c, due: Date.now(), seen: true, interval: 0, reps: 0 });
  return true;
}

export function legalDests(fen) {
  const ch = new Chess(fen);
  const dests = new Map();
  for (const m of ch.moves({ verbose: true })) {
    if (!dests.has(m.from)) dests.set(m.from, []);
    dests.get(m.from).push(m.to);
  }
  return dests;
}
