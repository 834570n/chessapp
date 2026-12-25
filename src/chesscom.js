// Chess.com Published-Data API sync + deviation finder.
// Archives are fetched one month at a time: parallel requests to the PubAPI have been
// reported to drop the CORS header.
import { Chess } from 'chess.js';
import { parseGame, fenKey, mainline } from './pgn.js';
import { allGames, putGame, getGame, allChapters, getSetting, setSetting } from './db.js';
import { repertoireIndex, textHash } from './repertoire.js';
import { reviewGame } from './review.js';

const API = 'https://api.chess.com/pub/player';

async function getJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (res.status === 404) throw new Error('Chess.com user not found');
  if (res.status === 429) throw new Error('Chess.com rate limit hit; try again in a minute');
  if (!res.ok) throw new Error(`Chess.com error ${res.status}`);
  return res.json();
}

// Sync the last `months` monthly archives (always re-fetches the current month).
export async function syncChessCom(username, { months = 6, onProgress } = {}) {
  const user = username.trim().toLowerCase();
  if (!user) throw new Error('Set your Chess.com username in Settings');
  const { archives = [] } = await getJson(`${API}/${encodeURIComponent(user)}/games/archives`);
  const recent = archives.slice(-months);
  let added = 0;
  for (let i = 0; i < recent.length; i++) {
    if (onProgress) onProgress(`Fetching ${recent[i].split('/').slice(-2).join('-')} (${i + 1}/${recent.length})`);
    const { games = [] } = await getJson(recent[i]);
    for (const g of games) {
      if (g.rules !== 'chess' || !g.pgn) continue;
      const id = g.url;
      if (await getGame(id)) continue;
      const myColor = g.white.username.toLowerCase() === user ? 'white' : 'black';
      const me = g[myColor];
      await putGame({
        id,
        pgn: g.pgn,
        white: g.white.username,
        black: g.black.username,
        whiteRating: g.white.rating,
        blackRating: g.black.rating,
        myColor,
        myResult: me.result, // win, checkmated, resigned, timeout, agreed, stalemate...
        score: me.result === 'win' ? 1 : ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'].includes(me.result) ? 0.5 : 0,
        timeClass: g.time_class,
        timeControl: g.time_control,
        endTime: (g.end_time || 0) * 1000,
        eco: (/\[ECOUrl "[^"]*\/([^"/]+)"\]/.exec(g.pgn) || [])[1] || '',
        deviation: null,
        analysis: null,
      });
      added++;
    }
    await new Promise((r) => setTimeout(r, 400)); // be polite to the API
  }
  return added;
}

// Strip Chess.com clock comments etc. and return mainline nodes.
export function gameNodes(pgn) {
  const clean = pgn.replace(/\{[^}]*\}/g, '');
  return mainline(parseGame(clean).root);
}

// Find where a game left the repertoire for good. A game that leaves it and comes back by
// another move order never really left, so only the last departure counts.
// Returns {ply, type: 'me'|'opponent'|'complete'|'none', played, expected[], fen, chapterId, name,
// entered: whether any position after the start was in the repertoire (left on move one: false)}
export function findDeviation(nodes, myColor, idx) {
  if (!nodes.length || !idx.has(fenKey(nodes[0].fen))) return { type: 'none' };
  const myTurn = myColor === 'white' ? 'w' : 'b';
  let i = 0;
  for (;;) {
    const pos = nodes[i];
    const next = nodes[i + 1];
    const e = idx.get(fenKey(pos.fen));
    if (!next) return { type: 'complete', ply: Math.max(0, i - 1) };
    if (!e.leaf && e.moves.has(next.uci)) { i++; continue; }
    const back = nodes.findIndex((n, k) => k > i + 1 && idx.has(fenKey(n.fen)));
    if (back > 0) { i = back; continue; }
    if (e.leaf) return { type: 'complete', ply: i, fen: pos.fen, chapterId: e.chapterId, name: e.name };
    return {
      type: pos.fen.split(' ')[1] === myTurn ? 'me' : 'opponent',
      ply: i,
      fen: pos.fen,
      played: next.san,
      playedUci: next.uci,
      expected: [...e.moves.values()],
      chapterId: e.chapterId,
      name: e.name,
      entered: i > 0,
    };
  }
}

// For a game between other people: the side whose moves follow your repertoire longest, as
// {color, ...deviation}, or null if the game never enters it.
export function findBookExit(nodes, idx) {
  const found = ['white', 'black'].map((color) => ({ color, ...findDeviation(nodes, color, idx[color]) }))
    .filter((d) => d.type !== 'none' && d.ply > 0); // ply 0: not even the first move is in it
  return found.sort((a, b) => b.ply - a.ply)[0] || null;
}

export async function analyzeDeviations() {
  const idx = { white: await repertoireIndex('white'), black: await repertoireIndex('black') };
  const games = await allGames();
  for (const g of games) {
    const nodes = gameNodes(g.pgn);
    const dev = findDeviation(nodes, g.myColor, idx[g.myColor]) || { type: 'none' };
    await putGame({ ...g, deviation: dev, plies: nodes.length - 1 });
  }
  return games.length;
}

// Compares every game with the repertoire again if anything changed since the last time: the
// repertoire, the way games are judged, or games not compared yet. Returns whether it did.
const JUDGED_BY = 2; // bump when findDeviation changes
export async function refreshDeviations() {
  const reps = (await allChapters()).filter((c) => c.kind === 'repertoire');
  const now = `${JUDGED_BY}:${textHash(reps.map((c) => `${c.id}|${c.orientation}|${c.pgn}`).sort().join('\n'))}`;
  if (await getSetting('deviationsFor', '') === now && !(await allGames()).some((g) => !g.deviation)) return false;
  await analyzeDeviations();
  await setSetting('deviationsFor', now);
  return true;
}

// The game may have been compared with the repertoire again while the engine ran.
async function saveReview(game) {
  await putGame({ ...game, ...(await getGame(game.id)), analysis: game.analysis });
}

// Engine pass over the whole game: an eval, the best line and any forced mate for every
// position. review.js turns these into explained key moments (both sides); `flags` keeps
// your own mistakes and blunders for the game list and the sync merge (both sides' when the
// game has no myColor). `save` stores the analysed record; library games pass their own.
export async function analyzeGameMoves(engine, game, { depth = 12, onProgress, save = saveReview } = {}) {
  const nodes = gameNodes(game.pgn);
  const evals = []; const pvs = []; const mates = [];
  for (let i = 0; i < nodes.length; i++) {
    if (onProgress) onProgress(i / nodes.length);
    const ch = new Chess(nodes[i].fen);
    if (ch.isGameOver()) {
      evals.push(ch.isCheckmate() ? (ch.turn() === 'w' ? -100 : 100) : 0);
      pvs.push([]); mates.push(null);
      continue;
    }
    const lines = await engine.analyse(nodes[i].fen, { depth });
    const top = lines[0];
    const sign = ch.turn() === 'w' ? 1 : -1;
    evals.push(top ? top.score : 0);
    pvs.push(top && top.pv ? top.pv.slice(0, 12) : []);
    mates.push(top && top.mate !== undefined ? sign * top.mate : null);
  }
  const { flags } = reviewGame(nodes, { evals, pvs, mates }, game.myColor);
  const analysis = { version: 2, depth, evals, pvs, mates, flags, at: Date.now() };
  await save({ ...game, analysis });
  return analysis;
}

// Reviews under way, by game id. They keep going when you leave the game, so a view that
// opens it again can pick its review up: {progress, onProgress, done: Promise}.
const reviews = new Map();
export function reviewsRunning() { return reviews.size > 0; }
export function runningReview(id) { return reviews.get(id) || null; }
export function startReview(engine, game, { depth, save } = {}) {
  if (reviews.has(game.id)) return reviews.get(game.id);
  const review = { progress: 0, onProgress: null };
  reviews.set(game.id, review);
  review.done = analyzeGameMoves(engine, game, {
    depth,
    save,
    onProgress: (p) => { review.progress = p; if (review.onProgress) review.onProgress(p); },
  }).finally(() => reviews.delete(game.id));
  return review;
}

// Aggregate report: where I go wrong, where my prep runs out. `seen` holds the keys of the
// positions I have been taught; without it, all of them count as taught.
export function deviationReport(games, seen = null) {
  const mine = new Map();
  const unlearned = new Map();
  const theirs = new Map();
  const outOf = { none: 0, complete: 0 };
  for (const g of games) {
    const d = g.deviation;
    if (!d) continue;
    // The starting position is in every repertoire, so a game that never entered it shows up
    // as leaving on move one. It counts here and is still listed with the move played.
    if (d.ply === 0 && !d.entered && (d.type === 'me' || d.type === 'opponent')) outOf.none++;
    if (d.type === 'none' || d.type === 'complete') { outOf[d.type]++; continue; }
    const k = `${g.myColor}|${fenKey(d.fen)}`;
    const map = d.type !== 'me' ? theirs : seen && !seen.has(fenKey(d.fen)) ? unlearned : mine;
    if (!map.has(k)) map.set(k, { key: fenKey(d.fen), fen: d.fen, color: g.myColor, expected: d.expected, name: d.name, chapterId: d.chapterId, count: 0, score: 0, played: new Map(), games: [] });
    const e = map.get(k);
    e.count++;
    e.score += g.score;
    e.played.set(d.played, (e.played.get(d.played) || 0) + 1);
    e.games.push(g.id);
  }
  const sort = (m) => [...m.values()].sort((a, b) => b.count - a.count);
  return { mine: sort(mine), unlearned: sort(unlearned), theirs: sort(theirs), outOf };
}
