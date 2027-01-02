// The lines the lessons teach, opening by opening. Most come ready-made from
// public/data/course.json (built by scripts/build-course.mjs: every move explained, with the
// engine's verdict and a master game); moves only your own chapters have become lines too.
//
// A line counts as learned once you have been tested on each of its positions, so progress lives
// in the drill cards alone and what you learned before lessons had whole lines still counts.
import { Chess } from 'chess.js';
import { allChapters, allSrs, getChapter, getSetting, putChapter } from './db.js';
import { START_FEN, mergeLine, parseGame, toPgn, treeFromMoves } from './pgn.js';
import { chapterKind, textHash } from './repertoire.js';
import { RECOVERED, cardMoves, dayKey, syncSrsFromChapters } from './srs.js';
import { packShapes, positionId, unpackShapes } from './lineFormat.js';
import { PATH, loadPath, pathReviews } from './path.js';
import { GUIDES } from './guides.js';
import { loadSize, planLine } from './plan.js';
import { IMPORT_GROUP } from './plans.js';
import { shortName, treeLines } from './importLines.js';
import { loadTraining } from './training.js';
import { visionDaily } from './vision.js';

export const OWN_GROUP = 'From your chapters';
export { IMPORT_GROUP };

let loaded = null;
export function loadCourse() {
  loaded ||= fetch('data/course.json', { cache: 'no-cache' })
    .then((r) => { if (!r.ok) throw new Error(`Could not load the lessons (${r.status})`); return r.json(); })
    .catch((e) => { loaded = null; throw e; });
  return loaded;
}

// Pure. Why each of your moves in the lines is played: Map("white <position id><move>" -> text). A move that
// several lines share has the same text in all of them.
export function moveNotes(course) {
  return new Map([...moveNoteIndex(course)].map(([key, note]) => [key, note[0]]));
}
// The same with the drawings: Map(… -> [text, shapes]). Kept, as it is asked for with every list of lines.
const noteIndex = new WeakMap();
function moveNoteIndex(course) {
  if (noteIndex.has(course)) return noteIndex.get(course);
  const out = new Map();
  for (const l of course.lines) {
    const side = sideOf(l.unit);
    const first = side === 'white' ? 0 : 1;
    l.keys.forEach((key, i) => {
      const note = course.notes[l.notes[first + 2 * i]];
      if (note?.[0] && !out.has(`${side} ${key}`)) out.set(`${side} ${key}`, note);
    });
  }
  noteIndex.set(course, out);
  return out;
}
export const loadMoveNotes = () => loadCourse().then(moveNotes).catch(() => new Map());
export const noteFor = (notes, side, fen, uci) => notes.get(`${side} ${positionId(fen)}${uci}`) || '';

const sideOf = (unitId) => PATH.find((u) => u.id === unitId).side;

// Pure. The lines of every opening, in teaching order: Map(opening -> [line]). A line is
// {id, unit, side, guide, section, name, group, summary, sans, marks, own, texts, cp, game}: `own`
// lists your moves as {at, key, card}, where `at` counts the moves before it, and `key` is the
// position and the move. `units` is what loadPath gives.
// Where your chapters play another move than the line, the line stops there: two answers to one
// position would both count as right. An opening you have no chapters of is one you have not taken up; its lines
// are shown whole, for when you do.
// `imports` are the chapters someone brought along (importLines.js): their lines come first in their opening.
export function buildLines({ course, units, cards, imports = [] }) {
  const byPosition = new Map(cards.map((c) => [`${c.color} ${positionId(c.fen)}`, c]));
  const taught = new Set();
  const out = new Map([...units.keys()].map((id) => [id, []]));
  for (const l of course.lines) {
    const side = sideOf(l.unit);
    const first = side === 'white' ? 0 : 1;
    const own = [];
    let stop = null;
    const unused = !units.get(l.unit)?.chapterIds.length;
    let other = false;
    l.keys.forEach((key, i) => {
      if (stop !== null) return;
      const card = byPosition.get(`${side} ${key.slice(0, 8)}`) || null;
      if (card && !cardMoves(card).some((m) => m.uci === key.slice(8))) { if (unused) other = true; else { stop = i; return; } }
      own.push({ at: first + 2 * i, key, card });
    });
    if (stop !== null && own.length < 2) continue;
    if (other) for (const o of own) o.card = null;
    else for (const o of own) taught.add(`${side} ${o.key}`);
    const length = stop === null ? undefined : own.at(-1).at + 1;
    const moves = l.moves.split(' ').slice(0, length);
    out.get(l.unit)?.push({
      ...l, side, own, sans: moves.map((m) => m.replace(/\?+$/, '')), marks: moves.map((m) => /\?*$/.exec(m)[0]),
      notes: l.notes.slice(0, length).map((n) => (n < 0 ? null : course.notes[n])), cp: l.cp.slice(0, length), game: l.game,
    });
  }
  const brought = new Map([...out.keys()].map((id) => [id, []]));
  for (const ch of imports) importedLines(ch, { units, byPosition, taught, out, brought, course });
  for (const [id, list] of brought) out.set(id, [...list, ...out.get(id)]);
  // What is left: positions of yours that no line above plays, each followed to its end.
  const left = new Map();
  for (const c of cards) if (!cardMoves(c).some((m) => taught.has(`${c.color} ${positionId(c.fen)}${m.uci}`))) left.set(c.key, c);
  const inside = new Set([...left.values()].map((c) => c.parentKey));
  for (const [id, entry] of units) {
    for (const c of entry.cards) {
      if (!left.has(c.key) || inside.has(c.key)) continue;
      if (!entry.chapterIds.includes(c.chapterId)) continue; // shared by two openings: once is enough
      out.get(id).push(ownLine(c, id, byPosition, left));
    }
  }
  return out;
}

// Every line of a chapter someone brought along, as it is in there. One that the course teaches move for move is
// the course's own, with its explanations. Other moves that the course knows borrow its words.
function importedLines(ch, { units, byPosition, taught, out, brought, course }) {
  const unitId = [...units].find(([, e]) => e.chapterIds.includes(ch.id))?.[0];
  if (!unitId) return;
  const side = ch.orientation === 'black' ? 'black' : 'white';
  const words = moveNoteIndex(course);
  const { headers, root } = parseGame(ch.pgn);
  const title = shortName(ch.name, headers.StudyName);
  for (const { moves, name } of treeLines(root, side)) {
    const own = moves.flatMap((n, at) => {
      if (n.parent.fen.split(' ')[1] !== side[0]) return [];
      const id = positionId(n.parent.fen);
      return [{ at, key: id + n.uci, card: byPosition.get(`${side} ${id}`) || null }];
    });
    for (const o of own) taught.add(`${side} ${o.key}`);
    const sans = moves.map((n) => n.san);
    const same = [...out.get(unitId), ...brought.get(unitId)].find((l) => l.sans.join(' ') === sans.join(' '));
    if (same) { same.imported = true; continue; }
    brought.get(unitId).push({
      id: `${ch.id}:${textHash(moves.map((n) => n.uci).join(' '))}`, unit: unitId, side, guide: null, section: null, name: name ? `${title}: ${name}` : title, group: IMPORT_GROUP, imported: true,
      summary: 'A line you brought in.', start: root.fen, sans, marks: moves.map((n) => (n.nags.includes(4) ? '??' : n.nags.includes(2) ? '?' : '')), own,
      notes: moves.map((n) => (n.comment || n.shapes.length ? [n.comment, packShapes(n.shapes.filter((s) => s.brush))] : words.get(`${side} ${positionId(n.parent.fen)}${n.uci}`) || null)), cp: [], game: null,
    });
  }
}

// The line that leads to one of your own positions and the move you play there.
function ownLine(card, unitId, byPosition, left) {
  const uci = cardMoves(card)[0].uci;
  const moves = [...card.line, { san: card.san, uci }];
  const ch = new Chess(card.startFen || START_FEN);
  const own = [];
  const numbers = [];
  const notes = moves.map(() => null);
  moves.forEach((m, at) => {
    numbers.push(moveNumber(ch.fen()));
    if (ch.turn() === card.color[0]) {
      const id = positionId(ch.fen());
      const c = byPosition.get(`${card.color} ${id}`) || null;
      own.push({ at, key: id + m.uci, card: c });
      if (c?.comment && c.uci === m.uci) notes[at] = [c.comment, ''];
    }
    ch.move(m.san);
  });
  const sans = moves.map((m) => m.san);
  const fresh = own.find((o) => o.card && left.has(o.card.key));
  const from = Math.max(0, fresh.at - 1);
  const label = `${numbers[from]}${sans[from]}`;
  return {
    id: `own:${card.key}`, unit: unitId, side: card.color, guide: null, section: null, name: `${card.chapterName}: ${label}`, group: OWN_GROUP,
    summary: 'A line from your own chapters.', start: card.startFen || START_FEN, sans, marks: sans.map(() => ''), own, notes, cp: [], game: null,
  };
}

// "3." or "3...", the number of the next move in a position.
const moveNumber = (fen) => { const f = fen.split(' '); return f[5] + (f[1] === 'w' ? '.' : '...'); };

export const isSeen = (o) => !!o.card?.seen;
export const isLearned = (line) => line.own.every(isSeen);
export const newMoves = (line) => line.own.filter((o) => !isSeen(o)).length;

// Progress through an opening's lines.
export function lineProgress(lines) { return { done: lines.filter(isLearned).length, total: lines.length }; }

// The line to learn next. It stays with the opening you worked on last until that has no lines
// left, then goes on with the others you have started. `only` picks among the lines given.
export function nextLine(lines, state, { after = null } = {}) {
  const open = PATH.filter((u) => state[u.id] && !state[u.id].paused).map((u) => u.id)
    .sort((a, b) => (state[b].at || 0) - (state[a].at || 0));
  const order = after ? [after, ...open.filter((id) => id !== after)] : open;
  for (const id of order) {
    const line = (lines.get(id) || []).find((l) => !isLearned(l));
    if (line) return line;
  }
  return null;
}

// Pure. Turns the positions due for review into whole lines to play from memory: [{line, until,
// due}], where `until` is the last of your moves to play and `due` the cards it reviews. The most
// overdue position comes first, with everything due on its line. Stops after about `limit` of them.
export function reviewLines(due, lines, limit = Infinity) {
  const all = [...lines.values()].flat();
  const waiting = new Map(due.map((c) => [c.key, c]));
  const out = [];
  let count = 0;
  for (const card of due) {
    if (count >= limit) break;
    if (!waiting.has(card.key)) continue;
    // Of the lines through this position, the one that reviews most; then the one you know best.
    let best = null;
    for (const line of all) {
      if (!line.own.some((o) => o.card?.key === card.key)) continue;
      const hits = line.own.filter((o) => o.card && waiting.has(o.card.key));
      const score = hits.length * 100 - newMoves(line);
      if (!best || score > best.score) best = { line, hits, score };
    }
    if (!best) { waiting.delete(card.key); continue; }
    out.push({ line: best.line, until: best.hits.at(-1).at, due: best.hits.map((o) => o.card) });
    for (const o of best.hits) waiting.delete(o.card.key);
    count += best.hits.length;
  }
  return out;
}

// Pure. The lines you have learned, in the order they need practice: [{line, last, solid}]. A line is `solid` once
// you were right on each of its moves three times in a row, when it was due; `last` is when you last played the
// move of it that has waited longest. Those not played today come first, and among them the ones you know least.
export function learnedLines(lines, now = Date.now()) {
  const today = dayKey(now);
  return [...lines.values()].flat().filter(isLearned).map((line) => {
    const least = Math.min(...line.own.map((o) => o.card.reps || 0));
    return { line, last: Math.min(...line.own.map((o) => o.card.lastReview || 0)), least: Math.min(least, RECOVERED), solid: least >= RECOVERED };
  }).sort((a, b) => (dayKey(a.last) === today) - (dayKey(b.last) === today) || a.least - b.least || a.last - b.last);
}

// The steps of a line, ready for the board: [{san, number, uci, fen, mark, mine, text, shapes, cp}], where
// step 0 is the starting position.
export function lineSteps(line) {
  const ch = new Chess(line.start || START_FEN);
  const mine = new Set(line.own.map((o) => o.at));
  const steps = [{ san: null, uci: null, fen: ch.fen(), mark: '', mine: false, text: '', shapes: [], cp: null }];
  line.sans.forEach((san, i) => {
    const number = moveNumber(ch.fen());
    const m = ch.move(san);
    const [text, shapes] = line.notes[i] || ['', ''];
    steps.push({ san: m.san, number, uci: m.from + m.to + (m.promotion || ''), from: m.from, to: m.to, piece: m.piece, captured: m.captured || null, fen: ch.fen(), mark: line.marks[i], mine: mine.has(i), text, shapes: unpackShapes(shapes), cp: line.cp[i] ?? null });
  });
  return steps;
}

// Which opponent moves are mistakes: the ones marked in the file, and any that cost a pawn or more
// by the engine's count.
export function withMarks(steps, side) {
  const sign = side === 'white' ? 1 : -1;
  return steps.map((s, i) => {
    if (s.mine || s.mark || i < 2 || s.cp === null || steps[i - 1].cp === null) return s;
    const lost = sign * (s.cp - steps[i - 1].cp);
    return lost >= 100 && sign * s.cp >= 80 ? { ...s, mark: '?' } : s;
  });
}

const PIECES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
// A move in words: "Play the knight to f3", "Bishop takes the knight on d5", "Castle kingside".
export function sayMove(step) {
  if (step.san.startsWith('O-O')) return `Castle ${step.san.startsWith('O-O-O') ? 'queenside' : 'kingside'}: move the king to ${step.to}`;
  const piece = PIECES[step.piece];
  const which = step.piece !== 'p' && /^[NBRQ][a-h1-8]x?[a-h]/.test(step.san) ? ` from ${step.from}` : '';
  const end = `${/=/.test(step.san) ? ` and make a ${PIECES[/=(.)/.exec(step.san)[1].toLowerCase()]}` : ''}${/#/.test(step.san) ? ', checkmate' : /\+/.test(step.san) ? ', check' : ''}`;
  if (step.captured) return `Take the ${PIECES[step.captured]} on ${step.to} with the ${piece}${step.piece === 'p' ? ` from ${step.from}` : which}${end}`;
  return `Play the ${piece}${which} to ${step.to}${end}`;
}

// ---- With the database ------------------------------------------------------------------

// Everything the lessons need: {units, state, training, lines}. `lines` has every opening of the catalogue;
// `training` says which are yours, and in which order they are learned.
export async function loadLines() {
  const [path, course, training] = await Promise.all([loadPath(), loadCourse(), loadTraining()]);
  return { ...path, training, lines: buildLines({ course, units: path.units, imports: path.imports, cards: await allSrs() }) };
}

// Today's work: lines due for review, about `limit` positions at most, and the next line of the
// plan. `line` is null once you have learned one today, and while more is due than one session
// holds (`held`): new lines on top of a pile of reviews would only be forgotten.
export function todayPlan({ units, state, lines, training }, { now = Date.now(), limit = 18, learned = 0 } = {}) {
  const due = pathReviews(units, state, { now });
  const held = due.length > limit;
  return { due: due.length, held, reviews: reviewLines(due, lines, limit), line: held || learned ? null : planLine(lines, state, training.stages) };
}

// loadLines with today's work added: {units, state, training, lines, size, log, vision, due, held, reviews, line}. `log`
// is the plan's log.
export async function loadToday(now = Date.now()) {
  const [path, size, log] = [await loadLines(), await loadSize(), await getSetting('planLog', {})];
  const today = log[dayKey(now)] || {};
  return { ...path, size, log, vision: await visionDaily(), ...todayPlan(path, { now, limit: size.reviews, learned: (today.lines || 0) + (today.held || 0) }) };
}

// Makes sure every move of yours in a line has a drill card. Moves your chapters lack go into a
// chapter of their own. Returns the line with its cards.
export async function prepareLine(line) {
  if (line.own.some((o) => !o.card)) {
    const guide = GUIDES.find((g) => g.id === line.guide);
    const unit = PATH.find((u) => u.id === line.unit);
    const id = guide ? `u-${line.side}-guide-${guide.id}` : `u-${line.side}-lines-${unit.id}`;
    const name = guide ? `Guide: ${guide.name}` : `Lines: ${unit.name}`;
    const section = guide ? guide.section : line.section;
    const old = await getChapter(id);
    const game = old ? parseGame(old.pgn) : { headers: { Event: name, Result: '*', Orientation: line.side, Section: section }, root: treeFromMoves([]) };
    mergeLine(game.root, treeFromMoves(line.sans));
    await putChapter({
      ...(old || { id, set: line.side, name, orientation: line.side, kind: chapterKind(line.side, name), order: (await allChapters()).length, headers: { Event: name, Result: '*', Section: section } }),
      pgn: toPgn(game.headers, game.root), updated: Date.now(),
    });
  }
  await syncSrsFromChapters();
  const cards = new Map((await allSrs()).filter((c) => c.color === line.side).map((c) => [positionId(c.fen), c]));
  return { ...line, own: line.own.map((o) => ({ ...o, card: cards.get(o.key.slice(0, 8)) || null })) };
}
