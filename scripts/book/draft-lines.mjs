// Drafts the columns of the opening book: for each chapter, the main line masters play and the
// most common ways to leave it, from the Lichess masters database. Names and ideas are then
// written by hand in lines.txt, which is what the book is built from.
//
//   node scripts/book/draft-lines.mjs [chapter id …] > draft.txt
//
// One request at a time; answers are cached in .book-masters.json.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { Chess } from 'chess.js';
import { fenKey } from '../../src/pgn.js';
import { CHAPTERS, sansOf, subChapters } from '../../src/bookChapters.js';

const CACHE = '.book-masters.json';
const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
const names = JSON.parse(readFileSync('public/data/openings.json', 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let asked = 0;

async function masters(fen) {
  const k = fenKey(fen);
  if (cache[k]) return cache[k];
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&moves=8&topGames=0`);
    if (res.status === 429) { process.stderr.write('rate limited, waiting a minute\n'); await sleep(61000); continue; }
    if (!res.ok) throw new Error(`explorer ${res.status}`);
    const b = await res.json();
    cache[k] = { total: b.white + b.draws + b.black, moves: b.moves.map((m) => [m.san, m.white + m.draws + m.black]) };
    if (++asked % 50 === 0) { writeFileSync(CACHE, JSON.stringify(cache)); process.stderr.write(`${asked} asked\n`); }
    await sleep(120);
    return cache[k];
  }
  throw new Error('explorer kept rate limiting');
}

const after = (fen, san) => { const g = new Chess(fen); g.move(san); return g.fen(); };
const play = (sans) => sans.reduce(after, new Chess().fen());
const chapterKeys = new Set(CHAPTERS.map((c) => fenKey(play(sansOf(c.moves)))));

// Follows the most played move to `end` plies, noting the other popular moves on the way.
async function follow(sans, reach, end) {
  const line = [...sans];
  let fen = play(line);
  const branches = [];
  while (line.length < end) {
    const d = await masters(fen);
    if (d.total < 4 || !d.moves.length) break;
    for (const [san, n] of d.moves.slice(1)) if (n / d.total >= 0.07 && n >= 4) branches.push({ sans: [...line, san], reach: (reach * n) / d.total });
    reach *= d.moves[0][1] / d.total;
    line.push(d.moves[0][0]);
    fen = after(fen, line.at(-1));
  }
  return { line, branches };
}

const wanted = process.argv.slice(2);
for (const c of CHAPTERS.filter((x) => !wanted.length || wanted.includes(x.id))) {
  const start = sansOf(c.moves);
  const kids = subChapters(c.id).length;
  const columns = c.core ? (kids ? 6 : 5) : kids ? 5 : 3;
  const end = Math.max(16, Math.min(22, start.length + 11));
  const lines = [];
  let queue = [{ sans: start, reach: 1 }];
  while (lines.length < columns && queue.length) {
    // Early, popular choices first; positions with a chapter of their own count for less here.
    const value = (b) => b.reach * 0.93 ** (b.sans.length - start.length) * (b.sans.length > start.length && chapterKeys.has(fenKey(play(b.sans))) ? 0.5 : 1);
    queue.sort((a, b) => value(b) - value(a));
    const { line, branches } = await follow(queue[0].sans, queue[0].reach, end);
    queue = [...queue.slice(1), ...branches];
    // Skip a line that only reaches an earlier one by another move order.
    const last = fenKey(play(line));
    if (!lines.some((l) => fenKey(play(l)) === last)) lines.push(line);
  }
  console.log(`# ${c.id}  ${c.name}`);
  for (const line of lines) {
    let name = '';
    const g = new Chess();
    for (const s of line) { g.move(s); name = names[fenKey(g.fen())]?.[1] || name; }
    console.log(`${line.map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ')} | ${name}`);
  }
  writeFileSync(CACHE, JSON.stringify(cache));
}
