// Builds public/data/course.json, the lines the lessons teach, from the opening guides
// (public/data/guides.pgn) and the further lines (public/data/lines.pgn, same format). Adds
// Stockfish's verdict on every position and, from the Lichess masters database, a real game that
// follows each line.
//
//   node scripts/build-course.mjs            everything (engine and database answers are cached)
//   node scripts/build-course.mjs --fresh    also looks up the master games of unchanged lines again
//   node scripts/build-course.mjs --check    only lists moves of yours that have no explanation
//
// Run it after every change to either file; a test checks that course.json is up to date.
import { readFileSync, writeFileSync } from 'node:fs';
import { readCourse, sourceOf } from './course-lines.mjs';
import { GROUPS, packShapes } from '../src/lineFormat.js';
import { fenKey, mainline, parseGame } from '../src/pgn.js';

const lines = readCourse((name) => readFileSync(`public/data/${name}.pgn`, 'utf8'));
const bare = new Map();
for (const l of lines) for (const s of l.steps) if (s.mine && !s.text) bare.set(fenKey(s.fen), `${l.unit} | ${l.steps.slice(0, s.ply).map((x) => x.san).join(' ')}`);
for (const l of lines) if (!GROUPS.includes(l.group)) console.log(`UNKNOWN GROUP ${l.group}: ${l.name}`);
for (const line of bare.values()) console.log(`no explanation: ${line}`);
console.log(`${lines.length} lines, ${bare.size} moves without an explanation`);
if (process.argv.includes('--check')) process.exit();

const { evaluateAll } = await import('./book/engine.mjs');
const { gamesAt, pgnOf, save } = await import('./book/masters.mjs');

// A line whose moves have not changed keeps its verdicts and the master game it had: the engine and the database
// answer slowly.
const before = process.argv.includes('--fresh') ? { lines: [], games: {} } : JSON.parse(readFileSync('public/data/course.json', 'utf8'));
const movesOf = (l) => l.steps.map((s) => s.san + s.mark).join(' ');
const kept = new Map(before.lines.map((l) => [`${l.unit} ${l.moves}`, l]));
const keptOf = (l) => kept.get(`${l.unit} ${movesOf(l)}`);
const evals = await evaluateAll(lines.filter((l) => !keptOf(l)).flatMap((l) => l.steps.map((s) => s.fen)));

// The game that follows the line furthest, at least past its first moves; then one with a winner,
// then the best-rated players. A game is used for one line only, if there is another.
const games = {};
const MIN_PLIES = 5;
async function gameFor(line) {
  for (let i = line.steps.length - 1; i >= Math.min(MIN_PLIES, line.steps.length - 1); i--) {
    const list = await gamesAt(line.steps[i].fen);
    if (!list.length) continue;
    const mine = line.side;
    const rank = (g) => (games[g.id] ? 4 : 0) + (g.winner === mine ? 0 : g.winner ? 2 : 1);
    const pick = [...list].sort((a, b) => rank(a) - rank(b))[0];
    const { headers, root } = parseGame(await pgnOf(pick.id));
    const nodes = mainline(root);
    // The game may have reached the position by another road: count its own moves.
    const at = nodes.findIndex((n) => fenKey(n.fen) === fenKey(line.steps[i].fen));
    if (at < 0) continue;
    const known = (x) => (x || '').replace(/^\?$/, '');
    games[pick.id] ||= [headers.White, headers.Black, known(headers.Event), known(headers.Site), Number(headers.Date.slice(0, 4)), headers.Result, nodes.slice(1).map((n) => n.san).join(' ')];
    return [pick.id, at, i + 1];
  }
  return null;
}

const found = new Map();
for (const l of lines) {
  const game = keptOf(l)?.game;
  if (game === undefined) continue;
  found.set(l, game);
  if (game) games[game[0]] = before.games[game[0]];
}
for (const l of lines) if (!found.has(l)) found.set(l, await gameFor(l));

const notes = [];
const noteAt = new Map();
const noteOf = (s) => {
  if (!s.text && !s.shapes.length) return -1;
  const note = [s.text, packShapes(s.shapes)];
  const key = JSON.stringify(note);
  if (!noteAt.has(key)) { noteAt.set(key, notes.length); notes.push(note); }
  return noteAt.get(key);
};
const out = [];
for (const l of lines) {
  out.push({
    id: l.id, unit: l.unit, guide: l.guide, section: l.section, name: l.name, group: l.group, summary: l.summary,
    moves: movesOf(l),
    keys: l.steps.filter((s) => s.mine).map((s) => s.before + s.uci),
    notes: l.steps.map(noteOf), cp: keptOf(l)?.cp || l.steps.map((s) => evals[fenKey(s.fen)].cp), game: found.get(l),
  });
}
save();
writeFileSync('public/data/course.json', JSON.stringify({ source: sourceOf((name) => readFileSync(`public/data/${name}.pgn`, 'utf8')), lines: out, notes, games }));
console.log(`${Object.keys(games).length} games, ${out.filter((l) => !l.game).length} lines without one`);
