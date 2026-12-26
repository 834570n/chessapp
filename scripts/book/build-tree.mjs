// Builds public/data/book-tree.json (see src/bookTree.js): the moves masters play from every
// position in the opening tables, and from the positions those moves lead to while plenty of
// games remain.
//
//   node scripts/book/build-tree.mjs
//
// Needs the Lichess masters database for new positions (one request at a time) and Stockfish
// for the moves that leave the tables.
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { fenKey } from '../../src/pgn.js';
import { hash } from '../../src/bookTree.js';
import { BRANCH_NODES, evaluateAll } from './engine.mjs';
import { save, statsAt } from './masters.mjs';

const POPULAR = 1000; // follow a branch while this many master games went through it
const SHARE = 0.05; // … and at least this part of them played the move
const MAX_PLY = 30;
const LISTED = 5; // moves shown per position

const start = new Chess().fen();
const seen = new Map([[fenKey(start), start]]);
const queue = [[start, 0]];
const book = JSON.parse(readFileSync('public/data/book.json', 'utf8'));
for (const { columns, named, keys = [] } of Object.values(book)) {
  for (const [moves] of [...columns, ...keys, ...named.map(([, , m]) => [m])]) {
    const g = new Chess();
    moves.split(' ').forEach((san, i) => {
      g.move(san);
      const k = fenKey(g.fen());
      if (!seen.has(k)) { seen.set(k, g.fen()); queue.push([g.fen(), i + 1]); }
    });
  }
}

const rows = [];
const children = [];
while (queue.length) {
  const [fen, ply] = queue.shift();
  const { w, d, b, moves } = await statsAt(fen);
  const total = w + d + b;
  if (!total) continue;
  // One stray game says little, unless there is nothing else.
  const listed = moves.filter(([, n], i) => i === 0 || (n > 1 && n / total >= 0.03)).slice(0, LISTED).map(([san, n]) => {
    const g = new Chess(fen);
    g.move(san);
    const child = g.fen();
    children.push(child);
    if (n >= POPULAR && n / total >= SHARE && ply < MAX_PLY && !seen.has(fenKey(child))) { seen.set(fenKey(child), child); queue.push([child, ply + 1]); }
    return [san, n, child];
  });
  rows.push({ fen, w, d, b, listed });
  if (rows.length % 500 === 0) process.stderr.write(`${rows.length} positions, ${queue.length} to go\n`);
}
save();

const evals = await evaluateAll(children, BRANCH_NODES);
const out = {};
for (const { fen, w, d, b, listed } of rows) {
  const id = hash(fen);
  if (out[id]) throw new Error(`Two positions share the name ${id}`);
  out[id] = [w, d, b, ...listed.flatMap(([san, n, child]) => [san, n, evals[fenKey(child)].cp])];
}
writeFileSync('public/data/book-tree.json', JSON.stringify(out));
console.log(`${rows.length} positions, ${children.length} moves`);
