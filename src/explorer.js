// Opening explorer: what is played from a position, and how it scores.
// Sources:
//  - 'masters': Lichess masters database (online; no account needed)
//  - 'lichess': Lichess players database (online; needs a personal Lichess API token)
//  - 'library': your imported library games (offline)
//  - 'mine':    your synced Chess.com games (offline)
// Online answers are cached in IndexedDB, so positions you have looked at work offline.
import { parseGame, mainline, fenKey } from './pgn.js';
import { getCached, putCached, chaptersBySet, allGames } from './db.js';

const API = 'https://explorer.lichess.ovh';
const DAY = 86400e3;
const TTL = { masters: 30 * DAY, lichess: 7 * DAY };
const LOCAL_MAX_PLY = 40;

export const SOURCES = [
  { id: 'masters', label: 'Masters' },
  { id: 'lichess', label: 'Lichess' },
  { id: 'library', label: 'Library' },
  { id: 'mine', label: 'My games' },
];

export function explorerUrl(source, fen, { speeds, ratings } = {}) {
  const u = new URL(`${API}/${source}`);
  u.searchParams.set('fen', fen);
  u.searchParams.set('moves', '20');
  if (source === 'lichess') {
    u.searchParams.set('variant', 'standard');
    if (speeds && speeds.length) u.searchParams.set('speeds', speeds.join(','));
    if (ratings && ratings.length) u.searchParams.set('ratings', ratings.join(','));
    u.searchParams.set('topGames', '0');
    u.searchParams.set('recentGames', '0');
  } else {
    u.searchParams.set('topGames', '8');
  }
  return u.href;
}

function withShares(white, draws, black, moves) {
  const total = white + draws + black;
  return {
    total, white, draws, black,
    moves: moves
      .map((m) => ({ ...m, total: m.white + m.draws + m.black }))
      .map((m) => ({ ...m, share: total ? m.total / total : 0 }))
      .sort((a, b) => b.total - a.total),
  };
}

// The Lichess explorer writes castling as king-takes-rook (e1h1); chess.js and the move
// trees use the king's destination square (e1g1).
const CASTLE = { e1h1: 'e1g1', e1a1: 'e1c1', e8h8: 'e8g8', e8a8: 'e8c8' };
const castleUci = (m) => (/^O-O/.test(m.san) && CASTLE[m.uci] ? CASTLE[m.uci] : m.uci);
function fixCastling(data) {
  if (!data.moves.some((m) => castleUci(m) !== m.uci)) return data;
  return { ...data, moves: data.moves.map((m) => ({ ...m, uci: castleUci(m) })) };
}

function normalize(body) {
  const r = withShares(body.white, body.draws, body.black, (body.moves || []).map((m) => ({
    uci: m.uci, san: m.san, white: m.white, draws: m.draws, black: m.black, averageRating: m.averageRating,
  })));
  r.opening = body.opening || null;
  r.topGames = (body.topGames || []).map((g) => ({
    id: g.id, uci: g.uci, winner: g.winner, year: g.year,
    white: g.white && g.white.name, black: g.black && g.black.name,
  }));
  return r;
}

// One request at a time: the Lichess API asks clients not to send requests in parallel.
let queue = Promise.resolve();
function serial(fn) {
  const p = queue.then(fn, fn);
  queue = p.catch(() => {});
  return p;
}

function cacheKey(source, fen, { speeds, ratings } = {}) {
  const filters = source === 'lichess' ? `${(speeds || []).join(',')}/${(ratings || []).join(',')}` : '';
  return `${source}|${filters}|${fenKey(fen)}`;
}

// Answers seen this session, for showing move popularity in the move tree without asking again.
const memo = new Map();
const memoKey = (source, fen) => `${source}|${fenKey(fen)}`;
// Every answer passes through here, cached ones included (saved before the castling fix).
function remember(source, fen, data) { data = fixCastling(data); memo.set(memoKey(source, fen), data); return data; }
export function peekExplorer(source, fen) { return memo.get(memoKey(source, fen)) || null; }
export function clearExplorerMemo() { memo.clear(); }

// Fill the session memo from saved answers (never the network) for these positions.
export async function warmExplorer(source, fens, opts = {}) {
  for (const fen of fens) {
    if (memo.has(memoKey(source, fen))) continue;
    if (source === 'library' || source === 'mine') { remember(source, fen, await localExplorer(source, fen)); continue; }
    const hit = await getCached(cacheKey(source, fen, opts));
    if (hit) remember(source, fen, hit.data);
  }
}

export async function remoteExplorer(source, fen, opts = {}) {
  const { fetchFn = fetch, token = '', now = Date.now(), speeds, ratings } = opts;
  const key = cacheKey(source, fen, opts);
  const hit = await getCached(key);
  if (hit && now - hit.at < TTL[source]) return remember(source, fen, { ...hit.data, cached: true });
  const stale = (err) => {
    if (hit) return remember(source, fen, { ...hit.data, cached: true, stale: true });
    throw err;
  };
  // A 429 from Lichess often arrives without CORS headers, so the browser reports it as a
  // network failure. Long runs (retryWait > 0) treat a failure while online as a rate limit:
  // wait as Lichess asks (a minute), then try once more.
  const { retryWait = 0, onWait } = opts;
  const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
  const request = () => serial(() => fetchFn(explorerUrl(source, fen, { speeds, ratings }), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  }));
  const pause = async () => { if (onWait) onWait(retryWait); await new Promise((r) => setTimeout(r, retryWait)); };
  let res;
  try {
    res = await request();
  } catch (e) {
    if (!retryWait || offline()) return stale(new Error('Explorer needs a connection for positions you have not looked at before'));
    await pause();
    try { res = await request(); } catch (e2) {
      return stale(new Error('Lichess is not answering (probably limiting requests); try again in a few minutes'));
    }
  }
  if (res.status === 429 && retryWait) { await pause(); res = await request(); }
  if (res.status === 401) throw new Error('The Lichess database needs a Lichess API token (Settings > Explorer)');
  if (res.status === 429) return stale(new Error('Lichess rate limit hit; wait a minute and try again'));
  if (!res.ok) return stale(new Error(`Explorer error ${res.status}`));
  const data = normalize(await res.json());
  await putCached(key, { at: now, data });
  return remember(source, fen, data);
}

// ---- Local explorer over your own games ----------------------------------------------

const localIndex = new Map(); // source -> Promise<Map(fenKey -> {white, draws, black, moves: Map(uci -> move)})>
export function invalidateLocalExplorer(source = null) {
  if (source) localIndex.delete(source); else localIndex.clear();
  for (const k of [...memo.keys()]) if (!source || k.startsWith(`${source}|`)) if (k.startsWith('library|') || k.startsWith('mine|')) memo.delete(k);
}

function addGame(idx, nodes, result, gameId) {
  const w = result === '1-0' ? 1 : 0;
  const b = result === '0-1' ? 1 : 0;
  const d = result === '1/2-1/2' ? 1 : 0;
  if (!w && !b && !d) return; // unfinished or unknown result
  for (let i = 0; i < nodes.length - 1 && i < LOCAL_MAX_PLY; i++) {
    const k = fenKey(nodes[i].fen);
    let pos = idx.get(k);
    if (!pos) { pos = { white: 0, draws: 0, black: 0, moves: new Map() }; idx.set(k, pos); }
    pos.white += w; pos.draws += d; pos.black += b;
    const next = nodes[i + 1];
    let m = pos.moves.get(next.uci);
    if (!m) { m = { uci: next.uci, san: next.san, white: 0, draws: 0, black: 0, games: [] }; pos.moves.set(next.uci, m); }
    m.white += w; m.draws += d; m.black += b;
    if (m.games.length < 50) m.games.push(gameId);
  }
}

async function buildIndex(source) {
  const idx = new Map();
  if (source === 'library') {
    for (const c of await chaptersBySet('library')) {
      const { headers, root } = parseGame(c.pgn);
      addGame(idx, mainline(root), headers.Result, c.id);
    }
  } else if (source === 'mine') {
    for (const g of await allGames()) {
      const { root } = parseGame(g.pgn.replace(/\{[^}]*\}/g, ''));
      const whiteScore = g.myColor === 'white' ? g.score : 1 - g.score;
      addGame(idx, mainline(root), whiteScore === 1 ? '1-0' : whiteScore === 0 ? '0-1' : '1/2-1/2', g.id);
    }
  }
  return idx;
}

export async function localExplorer(source, fen) {
  if (!localIndex.has(source)) localIndex.set(source, buildIndex(source));
  const pos = (await localIndex.get(source)).get(fenKey(fen));
  if (!pos) return remember(source, fen, withShares(0, 0, 0, []));
  return remember(source, fen, withShares(pos.white, pos.draws, pos.black, [...pos.moves.values()]));
}

export function explore(source, fen, opts = {}) {
  return source === 'library' || source === 'mine' ? localExplorer(source, fen) : remoteExplorer(source, fen, opts);
}

export function formatCount(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e4) return `${Math.round(n / 1e3)}k`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(n);
}
