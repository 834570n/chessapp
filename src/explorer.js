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
  { id: 'lichess', label: 'Club', title: 'Lichess players at the ratings chosen in Settings' },
  { id: 'compare', label: 'Masters vs club', title: 'What masters play next to what players at your level play' },
  { id: 'library', label: 'Library' },
  { id: 'mine', label: 'My games' },
];

// 'compare' shows two databases; anything that needs one answer per position (move shares in
// the notation, the gap finder) uses the club one, or the masters one without a token.
export const dataSource = (source, token) => (source === 'compare' ? (token ? 'lichess' : 'masters') : source);

// Share of the points the side to move scores after this move.
export function moverScore(m, whiteToMove) {
  if (!m || !m.total) return null;
  return ((whiteToMove ? m.white : m.black) + m.draws / 2) / m.total;
}

// Masters and club answers for one position, move by move, sorted by what club players play
// (that is what you will meet). Tags:
//  'club'    – club players choose it far more often than masters (prepare for it);
//  'masters' – masters' choice that club players rarely find;
//  trap      – a popular club move that scores badly for the player who makes it.
export function compareMoves(masters, club, whiteToMove) {
  const rows = new Map();
  for (const m of (masters && masters.moves) || []) rows.set(m.uci, { uci: m.uci, san: m.san, masters: m, club: null });
  for (const m of (club && club.moves) || []) {
    const r = rows.get(m.uci) || { uci: m.uci, san: m.san, masters: null, club: null };
    r.club = m;
    rows.set(m.uci, r);
  }
  const share = (m) => (m ? m.share : 0);
  const haveClub = !!(club && club.total);
  const haveMasters = !!(masters && masters.total);
  for (const r of rows.values()) {
    r.tag = null;
    if (haveClub && haveMasters) {
      if (share(r.club) >= 0.05 && share(r.club) >= 2 * share(r.masters)) r.tag = 'club';
      else if (share(r.masters) >= 0.05 && share(r.masters) >= 2 * share(r.club)) r.tag = 'masters';
    }
    const score = moverScore(r.club, whiteToMove);
    r.trap = !!(r.club && r.club.total >= 50 && r.club.share >= 0.05 && score !== null && score <= 0.4);
  }
  return [...rows.values()].sort((a, b) => (haveClub ? share(b.club) - share(a.club) : 0) || share(b.masters) - share(a.masters));
}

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
  if (res.status === 401) throw new Error('The Lichess database needs a Lichess API token (Settings > Advanced > Opening explorer)');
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

const POSITION_GAMES = 200;
function addGame(idx, nodes, result, gameId) {
  const w = result === '1-0' ? 1 : 0;
  const b = result === '0-1' ? 1 : 0;
  const d = result === '1/2-1/2' ? 1 : 0;
  if (!w && !b && !d) return; // unfinished or unknown result
  for (let i = 0; i < nodes.length && i <= LOCAL_MAX_PLY; i++) {
    const k = fenKey(nodes[i].fen);
    let pos = idx.get(k);
    if (!pos) { pos = { white: 0, draws: 0, black: 0, moves: new Map(), games: [] }; idx.set(k, pos); }
    // Every game that reaches the position, for "games with this position".
    if (pos.games.length < POSITION_GAMES && !pos.games.includes(gameId)) pos.games.push(gameId);
    if (i === nodes.length - 1 || i === LOCAL_MAX_PLY) continue; // the game ends here: no next move
    pos.white += w; pos.draws += d; pos.black += b;
    const next = nodes[i + 1];
    let m = pos.moves.get(next.uci);
    if (!m) { m = { uci: next.uci, san: next.san, white: 0, draws: 0, black: 0, games: [] }; pos.moves.set(next.uci, m); }
    m.white += w; m.draws += d; m.black += b;
    if (m.games.length < 50) m.games.push(gameId);
  }
}

// The index maps positions to results and games; `about` describes each game for listing.
async function buildIndex(source) {
  const idx = new Map();
  const about = new Map();
  const year = (d) => (d && /^\d{4}/.test(d) ? d.slice(0, 4) : '');
  if (source === 'library') {
    for (const c of await chaptersBySet('library')) {
      const { headers, root } = parseGame(c.pgn);
      about.set(c.id, { id: c.id, white: headers.White || '?', black: headers.Black || '?', year: year(headers.Date), result: headers.Result || '*' });
      addGame(idx, mainline(root), headers.Result, c.id);
    }
  } else if (source === 'mine') {
    for (const g of (await allGames()).filter((x) => x.source !== 'practice')) {
      const { root } = parseGame(g.pgn.replace(/\{[^}]*\}/g, ''));
      const whiteScore = g.myColor === 'white' ? g.score : 1 - g.score;
      const result = whiteScore === 1 ? '1-0' : whiteScore === 0 ? '0-1' : '1/2-1/2';
      about.set(g.id, { id: g.id, white: g.white, black: g.black, year: g.endTime ? String(new Date(g.endTime).getFullYear()) : '', result });
      addGame(idx, mainline(root), result, g.id);
    }
  }
  return { idx, about };
}

export async function localExplorer(source, fen) {
  if (!localIndex.has(source)) localIndex.set(source, buildIndex(source));
  const { idx, about } = await localIndex.get(source);
  const pos = idx.get(fenKey(fen));
  if (!pos) return remember(source, fen, { ...withShares(0, 0, 0, []), games: [] });
  return remember(source, fen, {
    ...withShares(pos.white, pos.draws, pos.black, [...pos.moves.values()]),
    games: pos.games.map((id) => about.get(id)).filter(Boolean),
  });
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
