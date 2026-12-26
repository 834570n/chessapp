// Reads the hand-written tables in scripts/book/lines.txt:
//
//   # chapter id
//   1. e4 e5 2. Nf3 … | Name of the line | What it is about.
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { CHAPTERS, chapter, sansOf } from '../../src/bookChapters.js';

// The position after each move; throws on an illegal one.
export function fensOf(sans) {
  const g = new Chess();
  return sans.map((san) => { g.move(san); return g.fen(); });
}

// Rows of a file with "# chapter" headings and fields between bars, as Map(id -> [fields]).
export function readRows(file, fields) {
  const out = new Map(CHAPTERS.map((c) => [c.id, []]));
  let current = null;
  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) { current = line.slice(1).trim(); if (!chapter(current)) throw new Error(`No chapter "${current}"`); continue; }
    const parts = line.split('|').map((x) => x.trim());
    if (parts.length !== fields || parts.some((p) => !p)) throw new Error(`${file} needs ${fields} parts: ${line}`);
    out.get(current).push(parts);
  }
  return out;
}

export function readLines() {
  return new Map([...readRows('scripts/book/lines.txt', 3)].map(([id, rows]) => [id, rows.map(([moves, name, idea]) => {
    const sans = sansOf(moves);
    return { sans, name, idea, fens: fensOf(sans) };
  })]));
}
