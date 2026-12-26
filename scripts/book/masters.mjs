// The Lichess masters database, one request at a time. Answers are kept in .book-masters.json,
// so a second run only asks for what is new; it waits out the rate limit.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const CACHE = '.book-masters.json';
const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
let unsaved = 0;
export function save() { if (unsaved) writeFileSync(CACHE, JSON.stringify(cache)); unsaved = 0; }

async function ask(path, read) {
  if (cache[path]) return cache[path];
  for (let attempt = 0; attempt < 8; attempt++) {
    const res = await fetch(`https://explorer.lichess.ovh/${path}`).catch(() => null);
    if (!res || res.status === 429 || res.status >= 500) { await sleep(res?.status === 429 ? 61000 : 5000); continue; }
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    cache[path] = await read(res);
    if (++unsaved >= 100) save();
    await sleep(250);
    return cache[path];
  }
  throw new Error(`${path}: no answer`);
}

// The best-rated master games that reached a position, optionally from some years only.
export const gamesAt = (fen, years = '') => ask(`masters?moves=0&topGames=15${years}&fen=${encodeURIComponent(fen)}`, async (r) => (await r.json()).topGames.map((g) => ({
  id: g.id, white: g.white.name, black: g.black.name, year: g.year, winner: g.winner || null,
})));
export const pgnOf = (id) => ask(`masters/pgn/${id}`, (r) => r.text());

// { w, d, b, moves: [[san, games]] }: the results of all master games from a position and the
// moves played there, most played first.
export const statsAt = (fen) => ask(`masters?moves=30&topGames=0&fen=${encodeURIComponent(fen)}`, async (r) => {
  const x = await r.json();
  return { w: x.white, d: x.draws, b: x.black, moves: x.moves.map((m) => [m.san, m.white + m.draws + m.black]) };
});
