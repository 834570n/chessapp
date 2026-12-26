// Builds public/data/book.json, the opening tables and the list of every named line.
//
//   node scripts/book/build-book.mjs <folder with a.tsv … e.tsv>
//
// The folder holds the Lichess chess-openings dataset (CC0, see scripts/build-openings.mjs).
// The table columns, with their names and ideas, are written by hand in scripts/book/lines.txt
// (see lines.mjs).
//
// Every position is judged by Stockfish 19; scores are kept in .book-evals.json, so a rebuild
// only looks at what is new.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fenKey } from '../../src/pgn.js';
import { CHAPTERS, FILE_UNDER, sansOf } from '../../src/bookChapters.js';
import { DEEP_NODES, evaluateAll } from './engine.mjs';
import { fensOf, readLines, readRows } from './lines.mjs';

const dir = process.argv[2];
if (!dir) { console.error('usage: node scripts/book/build-book.mjs <tsv folder>'); process.exit(1); }

const columns = readLines();
// Positions to know in the main openings: moves | title | what to see | arrows and squares.
const keys = new Map([...readRows('scripts/book/keys.txt', 4)].map(([id, rows]) => [id, rows.map(([moves, name, idea, shapes]) => {
  const sans = sansOf(moves);
  return { sans, name, idea, shapes, fen: fensOf(sans).at(-1) };
})]));
const chapterAt = new Map();
for (const c of CHAPTERS) for (const m of [c.moves, ...(c.also || [])]) chapterAt.set(fenKey(fensOf(sansOf(m)).at(-1)), c.id);
const named = [];
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  for (const row of readFileSync(join(dir, `${f}.tsv`), 'utf8').trim().split('\n').slice(1)) {
    const [eco, name, pgn] = row.split('\t');
    const sans = sansOf(pgn);
    const fens = fensOf(sans);
    // The last chapter position the line passes through is the chapter it belongs to.
    const reached = fens.map((fen) => chapterAt.get(fenKey(fen))).filter(Boolean).at(-1);
    const id = reached || FILE_UNDER.find(([moves]) => sansOf(moves).every((san, i) => sans[i] === san))[1];
    named.push({ id, eco, name, sans, fen: fens.at(-1) });
  }
}
named.sort((a, b) => a.name.localeCompare(b.name) || a.sans.length - b.sans.length);

await evaluateAll([...[...columns.values()].flat().flatMap((c) => c.fens), ...[...keys.values()].flat().map((k) => k.fen), ...named.map((n) => n.fen)]);
// The ends of lines carry the verdict: where one is close to the line between two verdicts,
// judge it again with a much deeper search.
const ends = [...[...columns.values()].flat().map((l) => l.fens.at(-1)), ...[...keys.values()].flat().map((k) => k.fen), ...named.map((n) => n.fen)];
const shallow = await evaluateAll([]);
const close = ends.filter((f) => [50, 90, 180].some((t) => Math.abs(Math.abs(shallow[fenKey(f)].cp) - t) <= 12));
const evals = await evaluateAll(close, DEEP_NODES);
const cp = (fen) => evals[fenKey(fen)].cp;
const out = {};
for (const c of CHAPTERS) {
  out[c.id] = {
    columns: columns.get(c.id).map((l) => [l.sans.join(' '), l.name, l.idea, l.fens.map(cp)]),
    named: named.filter((n) => n.id === c.id).map((n) => [n.eco, n.name, n.sans.join(' '), cp(n.fen)]),
    ...(keys.get(c.id).length ? { keys: keys.get(c.id).map((k) => [k.sans.join(' '), k.name, k.idea, k.shapes, cp(k.fen)]) } : {}),
  };
}
writeFileSync('public/data/book.json', JSON.stringify(out));
console.log(`${[...columns.values()].flat().length} table lines and ${named.length} named lines in ${CHAPTERS.length} chapters`);
