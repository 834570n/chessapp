// Chess.com Published-Data API sync + deviation finder.
// Archives are fetched one month at a time: parallel requests to the PubAPI have been
// reported to drop the CORS header.
import { Chess } from 'chess.js';
import { parseGame, fenKey, mainline } from './pgn.js';
import { allGames, putGame, getGame } from './db.js';
import { repertoireIndex } from './repertoire.js';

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

// Find where a game left the repertoire.
// Returns {ply, type: 'me'|'opponent'|'complete'|'none', played, expected[], fen, chapterId, name,
// entered: whether any position after the start was in the repertoire (left on move one: false)}
export function findDeviation(nodes, myColor, idx) {
  const myTurn = myColor === 'white' ? 'w' : 'b';
  let lastIn = null;
  for (let i = 0; i < nodes.length - 1; i++) {
    const pos = nodes[i];
    const next = nodes[i + 1];
    const e = idx.get(fenKey(pos.fen));
    if (!e) {
      if (lastIn === null) return { type: 'none' }; // never entered the repertoire
      return { type: 'complete', ply: lastIn }; // reached the end of a line by transposition
    }
    lastIn = i;
    if (e.leaf) return { type: 'complete', ply: i, fen: pos.fen, chapterId: e.chapterId, name: e.name };
    if (e.moves.has(next.uci)) continue;
    const stm = pos.fen.split(' ')[1];
    return {
      type: stm === myTurn ? 'me' : 'opponent',
      ply: i,
      fen: pos.fen,
      played: next.san,
      playedUci: next.uci,
      expected: [...e.moves.values()],
      chapterId: e.chapterId,
      name: e.name,
      entered: i > 0 || nodes.slice(1).some((n) => idx.has(fenKey(n.fen))),
    };
  }
  return lastIn === null ? { type: 'none' } : { type: 'complete', ply: lastIn };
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

// Engine pass over my moves: flags mistakes (>=0.9 pawn loss) and blunders (>=2.0).
export async function analyzeGameMoves(engine, game, { depth = 12, onProgress } = {}) {
  const nodes = gameNodes(game.pgn);
  const myTurn = game.myColor === 'white' ? 'w' : 'b';
  const sign = game.myColor === 'white' ? 1 : -1;
  const evals = [];
  for (let i = 0; i < nodes.length; i++) {
    if (onProgress) onProgress(i / nodes.length);
    const lines = await engine.analyse(nodes[i].fen, { depth });
    const top = lines[0];
    const ch = new Chess(nodes[i].fen);
    let score = top ? top.score : 0;
    if (ch.isCheckmate()) score = ch.turn() === 'w' ? -100 : 100;
    else if (ch.isDraw() || ch.isStalemate()) score = 0;
    evals.push({ score, best: top ? top.san[0] : null, bestUci: top ? top.pv[0] : null });
  }
  const flags = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    if (nodes[i].fen.split(' ')[1] !== myTurn) continue;
    const before = sign * clamp(evals[i].score);
    const after = sign * clamp(evals[i + 1].score);
    const loss = before - after;
    if (loss >= 0.9 && nodes[i + 1].uci !== evals[i].bestUci) {
      flags.push({
        ply: i, fen: nodes[i].fen, played: nodes[i + 1].san, best: evals[i].best,
        loss: Math.round(loss * 100) / 100, severity: loss >= 2 ? 'blunder' : 'mistake',
        before, after,
      });
    }
  }
  const analysis = { depth, evals: evals.map((e) => e.score), flags, at: Date.now() };
  // The game may have been compared with the repertoire again while the engine ran.
  await putGame({ ...game, ...(await getGame(game.id)), analysis });
  return analysis;
}

// Reviews under way, by game id. They keep going when you leave the game, so a view that
// opens it again can pick its review up: {progress, onProgress, done: Promise}.
const reviews = new Map();
export function runningReview(id) { return reviews.get(id) || null; }
export function startReview(engine, game, { depth } = {}) {
  if (reviews.has(game.id)) return reviews.get(game.id);
  const review = { progress: 0, onProgress: null };
  reviews.set(game.id, review);
  review.done = analyzeGameMoves(engine, game, {
    depth,
    onProgress: (p) => { review.progress = p; if (review.onProgress) review.onProgress(p); },
  }).finally(() => reviews.delete(game.id));
  return review;
}

function clamp(v) { return Math.max(-10, Math.min(10, v)); }

// Aggregate report: where I go wrong, where my prep runs out.
export function deviationReport(games) {
  const mine = new Map();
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
    const map = d.type === 'me' ? mine : theirs;
    if (!map.has(k)) map.set(k, { key: fenKey(d.fen), fen: d.fen, color: g.myColor, expected: d.expected, name: d.name, chapterId: d.chapterId, count: 0, score: 0, played: new Map(), games: [] });
    const e = map.get(k);
    e.count++;
    e.score += g.score;
    e.played.set(d.played, (e.played.get(d.played) || 0) + 1);
    e.games.push(g.id);
  }
  const sort = (m) => [...m.values()].sort((a, b) => b.count - a.count);
  return { mine: sort(mine), theirs: sort(theirs), outOf };
}
