// Stockfish 19 (the full network the app ships) over a list of positions, several at a time.
// Scores are centipawns from White's side; a forced mate counts as 10000 minus the moves to it.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fenKey } from '../../src/pgn.js';
import { sansOf } from '../../src/bookChapters.js';
import { fensOf } from './lines.mjs';

const CACHE = '.book-evals.json';
// How hard to look, in positions searched. 200,000 is enough to tell a good opening move from a
// bad one (half of the scores are within 0.1 of Lichess's far deeper cloud analysis, nine in ten
// within 0.25); where a verdict hangs on less than that, look much deeper.
export const NODES = 200000;
export const DEEP_NODES = 1000000;
export const BRANCH_NODES = 100000; // moves that leave the tables

// Node runs the engine only from outside this package, whose files count as ES modules.
export function enginePath() {
  const dir = join(tmpdir(), 'chess-book-engine');
  mkdirSync(dir, { recursive: true });
  for (const ext of ['js', 'wasm']) {
    const to = join(dir, `stockfish-19-single.${ext}`);
    if (!existsSync(to)) copyFileSync(`public/engine/stockfish-19-single.${ext}`, to);
  }
  return join(dir, 'stockfish-19-single.js');
}

export function startEngine(path) {
  const p = spawn(process.execPath, [path], { stdio: ['pipe', 'pipe', 'ignore'] });
  let onLine = () => {};
  let buffer = '';
  p.stdout.on('data', (d) => {
    buffer += d;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const l of lines) onLine(l.trim());
  });
  const send = (s) => p.stdin.write(`${s}\n`);
  send('uci');
  send('setoption name Hash value 64');
  return {
    // `only` limits the search to one move of the position.
    evaluate: (fen, nodes, only = '') => new Promise((resolve) => {
      let score = null;
      onLine = (l) => {
        const m = /\bscore (cp|mate) (-?\d+)/.exec(l);
        if (m && !/bound/.test(l)) score = m[1] === 'cp' ? Number(m[2]) : Math.sign(Number(m[2]) || -1) * (10000 - Math.abs(Number(m[2])));
        if (!l.startsWith('bestmove')) return;
        resolve({ cp: fen.split(' ')[1] === 'w' ? score : -score, best: l.split(' ')[1], nodes });
      };
      send('ucinewgame');
      send(`position fen ${fen}`);
      send(`go nodes ${nodes}${only && ` searchmoves ${only}`}`);
    }),
    quit: () => p.kill(),
  };
}

// Scores from a deeper analysis, which replace ours: position -> { cp }.
function deeperScores() {
  const rows = readFileSync('scripts/book/scores.txt', 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(' | '));
  return Object.fromEntries(rows.map(([moves, cp]) => [fenKey(fensOf(sansOf(moves)).at(-1)), { cp: Number(cp) }]));
}

// Returns a map from position (fenKey) to { cp }, with at least the positions asked for.
export async function evaluateAll(fens, nodes = NODES, workers = cpus().length) {
  const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
  const deeper = deeperScores();
  const todo = [...new Map(fens.filter((f) => !deeper[fenKey(f)] && !(cache[fenKey(f)]?.nodes >= nodes)).map((f) => [fenKey(f), f])).values()];
  if (!todo.length) return { ...cache, ...deeper };
  const path = enginePath();
  let done = 0;
  await Promise.all(Array.from({ length: Math.min(workers, todo.length) }, async () => {
    const engine = startEngine(path);
    while (todo.length) {
      const fen = todo.shift();
      cache[fenKey(fen)] = await engine.evaluate(fen, nodes);
      if (++done % 100 === 0) { writeFileSync(CACHE, JSON.stringify(cache)); process.stderr.write(`${done} evaluated, ${todo.length} to go\n`); }
    }
    engine.quit();
  }));
  writeFileSync(CACHE, JSON.stringify(cache));
  return { ...cache, ...deeper };
}
