// Spaced repetition for repertoire positions (SM-2 style).
import { Chess } from 'chess.js';
import { parseGame, fenKey, walkTree, pathTo, mainline } from './pgn.js';
import { allSrs, putSrs, deleteSrs, allChapters, getSetting, setSetting } from './db.js';
import { textHash } from './repertoire.js';

const DAY = 24 * 3600 * 1000;

// Build the list of drillable positions from repertoire chapters:
// every node where it's the repertoire side to move and a move is given.
// `moves` lists every repertoire move there (mainline first); `uci`/`san` is the mainline one.
export function drillPositions(chapter) {
  const { root } = parseGame(chapter.pgn);
  const color = chapter.orientation === 'black' ? 'b' : 'w';
  const out = [];
  const trunk = new Set(mainline(root));
  walkTree(root, (n) => {
    if (!n.children.length) return;
    const stm = n.fen.split(' ')[1];
    if (stm !== color) return;
    const main = n.children[0];
    // My previous decision point is two plies back: there I played n.parent.uci.
    const myPrev = n.parent && n.parent.parent;
    out.push({
      key: fenKey(n.fen),
      fen: n.fen,
      startFen: root.fen,
      line: pathTo(n).slice(1).map((x) => ({ uci: x.uci, san: x.san })),
      parentKey: myPrev ? fenKey(myPrev.fen) : null,
      viaUci: myPrev ? n.parent.uci : null,
      uci: main.uci,
      san: main.san,
      moves: n.children.map((c) => ({ uci: c.uci, san: c.san })),
      comment: main.comment || '',
      prevSan: n.san,
      prevUci: n.uci,
      ply: n.ply,
      seq: out.length, // place in the chapter, main line first
      trunk: trunk.has(n), // on the chapter's main line
      chapterId: chapter.id,
      chapterName: chapter.name,
      color: chapter.orientation,
    });
  });
  return out;
}

// One card per position. A position reached in several places (transpositions, or several
// chapters) gets one card that accepts all their moves and belongs to all those chapters.
function wantedCards(chapters) {
  const wanted = new Map();
  for (const ch of chapters) {
    for (const p of drillPositions(ch)) {
      const w = wanted.get(p.key);
      if (!w) { wanted.set(p.key, { ...p, chapterIds: [p.chapterId] }); continue; }
      for (const m of p.moves) if (!w.moves.some((x) => x.uci === m.uci)) w.moves.push(m);
      if (!w.chapterIds.includes(p.chapterId)) w.chapterIds.push(p.chapterId);
      if (!w.comment && p.uci === w.uci) w.comment = p.comment; // a note explains its own move
      w.trunk ||= p.trunk;
    }
  }
  return wanted;
}

const POSITION_FIELDS = ['fen', 'uci', 'san', 'moves', 'comment', 'prevSan', 'prevUci', 'ply', 'seq', 'trunk', 'chapterId', 'chapterName', 'chapterIds', 'color', 'startFen', 'line', 'parentKey', 'viaUci'];
function samePosition(a, b) {
  return POSITION_FIELDS.every((f) => JSON.stringify(a[f]) === JSON.stringify(b[f]));
}

// Cards for positions shared between chapters were once stored without a schedule: the third
// successful review then gave them an invalid due date, and they never came back. Fill in
// whatever is missing; a card whose due date was lost is due now, at its last sound interval.
function repairSchedule(c) {
  const ok = Number.isFinite;
  if (ok(c.due) && ok(c.interval) && ok(c.ease) && ok(c.reps) && ok(c.lapses)) return c;
  const reps = ok(c.reps) ? c.reps : 0;
  return {
    ...c,
    reps,
    seen: !!c.seen,
    lapses: ok(c.lapses) ? c.lapses : 0,
    ease: ok(c.ease) ? c.ease : 2.5,
    interval: ok(c.interval) ? c.interval : reps >= 2 ? 4 : reps,
    due: ok(c.due) ? c.due : Date.now(),
  };
}

// What the cards were last made from: this version of the app and the text of every chapter.
function cardSource(chapters) {
  const version = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
  return textHash(JSON.stringify([version, ...chapters.map((c) => [c.id, c.name, c.orientation, textHash(c.pgn)])]));
}

// Bring the drill cards in line with the repertoire chapters: add new positions, update
// changed ones (keeping their schedule), and delete cards no chapter contains any more. Reading
// every chapter is slow on a phone, so while they are unchanged only the schedules are checked.
export async function syncSrsFromChapters() {
  const chapters = (await allChapters()).filter((c) => c.kind === 'repertoire');
  const source = cardSource(chapters);
  const existing = new Map((await allSrs()).map((r) => [r.key, r]));
  if (await getSetting('cardsFor') === source) {
    for (const c of existing.values()) { const sound = repairSchedule(c); if (sound !== c) await putSrs(sound); }
    return 0;
  }
  const wanted = wantedCards(chapters);
  let added = 0;
  for (const [key, pos] of wanted) {
    const ex = existing.get(key);
    if (!ex) {
      await putSrs({ ...pos, due: Date.now(), interval: 0, ease: 2.5, reps: 0, lapses: 0, seen: false });
      added++;
    } else {
      const sound = repairSchedule(ex);
      if (sound !== ex || !samePosition(ex, pos)) await putSrs({ ...sound, ...pos });
    }
  }
  for (const key of existing.keys()) if (!wanted.has(key)) await deleteSrs(key);
  await setSetting('cardsFor', source);
  return added;
}

// The positions you have been taught.
export async function seenKeys() { return new Set((await allSrs()).filter((c) => c.seen).map((c) => c.key)); }

export function cardMoves(card) {
  return card.moves && card.moves.length ? card.moves : [{ uci: card.uci, san: card.san }];
}

// The first moves of an opening: a guide teaches these in every line before going deeper.
const BASICS_PLIES = 14;

// `keys` limits the session to these positions, whichever chapters they are in, and gives the
// order in which to teach new ones; otherwise `order` compares two new cards.
export async function dueCards({ keys = null, chapterIds = null, color = null, limit = 30, includeNew = 10, order = null } = {}) {
  const now = Date.now();
  let cards = await allSrs();
  if (chapterIds && chapterIds.length) cards = cards.filter((c) => (c.chapterIds || [c.chapterId]).some((id) => chapterIds.includes(id)));
  if (keys) { const only = new Set(keys); cards = cards.filter((c) => only.has(c.key)); }
  if (color) cards = cards.filter((c) => c.color === color);
  const due = cards.filter((c) => c.seen && c.due <= now).sort((a, b) => a.due - b.due);
  const rank = new Map((keys || []).map((k, i) => [k, i]));
  const deep = (c) => Number(c.ply >= BASICS_PLIES);
  const teachingOrder = keys ? (a, b) => deep(a) - deep(b) || rank.get(a.key) - rank.get(b.key) : order || ((a, b) => a.ply - b.ply);
  const fresh = cards.filter((c) => !c.seen).sort(teachingOrder).slice(0, includeNew);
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
// A right answer before the card is due says little about remembering it, so it leaves the
// schedule as it was. (A card just missed is due within minutes and starts over.)
export async function grade(card, g) {
  const c = schedule(card, g);
  await putSrs(c);
  return c;
}

// Pure: the card with its schedule after an answer.
export function schedule(card, g) {
  const c = { ...card, seen: true };
  if (g !== 'again' && card.seen && card.reps > 0 && card.due > Date.now()) {
    c.lastReview = Date.now();
    return c;
  }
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
  return c;
}

// Mark a position as due now (used when a game shows you went wrong there).
export async function makeDueNow(key) {
  const cards = await allSrs();
  const c = cards.find((x) => x.key === key);
  if (!c) return false;
  await putSrs({ ...c, due: Date.now(), seen: true, interval: 0, reps: 0, edited: Date.now() });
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

// ---- Line flow, progress, trouble spots, streaks ---------------------------------------

// After I play `playedUci` in `card`'s position, the next position of mine along that line
// (after one opponent reply) that is waiting in `queue`; the most overdue one if several.
export function nextInLine(queue, card, playedUci) {
  const next = queue.filter((c) => c.parentKey === card.key && c.viaUci === playedUci);
  if (!next.length) return null;
  return next.reduce((a, b) => ((b.due ?? 0) < (a.due ?? 0) ? b : a));
}

export function chapterProgress(cards, chapters, now = Date.now()) {
  return chapters.map((ch) => {
    const mine = cards.filter((c) => (c.chapterIds || [c.chapterId]).includes(ch.id));
    return {
      id: ch.id, name: ch.name,
      total: mine.length,
      learned: mine.filter((c) => c.seen).length,
      due: mine.filter((c) => c.seen && c.due <= now).length,
      fresh: mine.filter((c) => !c.seen).length,
    };
  });
}

const RECOVERED = 3; // right answers in a row, each when it was due

// Positions missed and not yet recovered, most missed first, then most recently missed.
export function troubleSpots(cards, limit = 20) {
  const last = (c) => (c.mistakes && c.mistakes.length ? c.mistakes.at(-1).at : 0);
  return cards.filter((c) => (c.lapses || 0) > 0 && (c.reps || 0) < RECOVERED)
    .sort((a, b) => (b.lapses - a.lapses) || (last(b) - last(a)))
    .slice(0, limit);
}

export function noteMistake(card, san, at = Date.now()) {
  return { ...card, mistakes: [...(card.mistakes || []), { at, san }].slice(-10) };
}

function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function logReview(log, now = Date.now()) {
  const k = dayKey(now);
  return { ...log, [k]: (log[k] || 0) + 1 };
}

export function reviewsToday(log, now = Date.now()) { return log[dayKey(now)] || 0; }

// Days in a row with at least one review, ending today (or yesterday, until today is over).
export function streakDays(log, now = Date.now()) {
  const d = new Date(now);
  if (!log[dayKey(d.getTime())]) d.setDate(d.getDate() - 1);
  let n = 0;
  while (log[dayKey(d.getTime())]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
