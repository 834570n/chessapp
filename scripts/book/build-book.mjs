// Builds public/data/book.json, the opening tables and the list of every named line.
//
//   node scripts/book/build-book.mjs <folder with a.tsv … e.tsv>
//
// The folder holds the Lichess chess-openings dataset (CC0, see scripts/build-openings.mjs).
// The table columns, with their names and ideas, are written by hand in scripts/book/lines.txt:
//
//   # chapter id
//   1. e4 e5 2. Nf3 … | Name of the line | What it is about.
//
// Every position is judged by Stockfish 19; scores are kept in .book-evals.json, so a rebuild
// only looks at what is new.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chess.js';
import { fenKey } from '../../src/pgn.js';
import { CHAPTERS, FILE_UNDER, chapter, sansOf } from '../../src/bookChapters.js';
import { evaluateAll } from './engine.mjs';

const dir = process.argv[2];
if (!dir) { console.error('usage: node scripts/book/build-book.mjs <tsv folder>'); process.exit(1); }

// The position after each move; throws on an illegal one.
function fensOf(sans) {
  const g = new Chess();
  return sans.map((san) => { g.move(san); return g.fen(); });
}

const columns = new Map(CHAPTERS.map((c) => [c.id, []]));
let current = null;
for (const raw of readFileSync('scripts/book/lines.txt', 'utf8').split('\n')) {
  const line = raw.trim();
  if (!line) continue;
  if (line.startsWith('#')) { current = line.slice(1).trim(); if (!chapter(current)) throw new Error(`No chapter "${current}"`); continue; }
  const [moves, name, idea] = line.split('|').map((x) => x.trim());
  if (!name || !idea) throw new Error(`Needs a name and an idea: ${line}`);
  const sans = sansOf(moves);
  columns.get(current).push({ sans, name, idea, fens: fensOf(sans) });
}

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

const evals = await evaluateAll([...[...columns.values()].flat().flatMap((c) => c.fens), ...named.map((n) => n.fen)]);
const cp = (fen) => evals[fenKey(fen)].cp;
const out = {};
for (const c of CHAPTERS) {
  out[c.id] = {
    columns: columns.get(c.id).map((l) => [l.sans.join(' '), l.name, l.idea, l.fens.map(cp)]),
    named: named.filter((n) => n.id === c.id).map((n) => [n.eco, n.name, n.sans.join(' '), cp(n.fen)]),
  };
}
writeFileSync('public/data/book.json', JSON.stringify(out));
console.log(`${[...columns.values()].flat().length} table lines and ${named.length} named lines in ${CHAPTERS.length} chapters`);
