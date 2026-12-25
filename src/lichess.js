// Lichess game sync: your games from lichess.org, stored next to your Chess.com games so the
// "Where I go wrong" report, the My games explorer and the Opening Map use both.
// The games export streams one JSON object per line (ndjson); public games need no token.
import { putGame, getGame, getSetting, setSetting } from './db.js';
import { splitGames, parseHeaders } from './pgn.js';

const API = 'https://lichess.org/api/games/user';
const DRAWN = new Set(['draw', 'stalemate']);

// One exported game -> the app's game record. Exported for tests.
export function lichessGame(j, user) {
  const name = (p) => (p.user && p.user.name) || (p.aiLevel ? `Stockfish level ${p.aiLevel}` : 'Anonymous');
  const myColor = (j.players.white.user && j.players.white.user.id === user) ? 'white' : 'black';
  const won = j.winner === myColor;
  const lost = j.winner && j.winner !== myColor;
  const myResult = won ? 'win' : lost ? (j.status === 'mate' ? 'checkmated' : j.status === 'outoftime' ? 'timeout' : j.status === 'resign' ? 'resigned' : 'lose')
    : DRAWN.has(j.status) ? (j.status === 'stalemate' ? 'stalemate' : 'agreed') : 'agreed';
  return {
    id: `https://lichess.org/${j.id}`,
    source: 'lichess',
    pgn: j.pgn,
    white: name(j.players.white),
    black: name(j.players.black),
    whiteRating: j.players.white.rating || '?',
    blackRating: j.players.black.rating || '?',
    myColor,
    myResult,
    score: won ? 1 : lost ? 0 : 0.5,
    timeClass: j.speed,
    timeControl: j.clock ? `${j.clock.initial}+${j.clock.increment}` : '',
    endTime: j.lastMoveAt || j.createdAt || 0,
    eco: (j.opening && j.opening.eco) || '',
    deviation: null,
    analysis: null,
  };
}

// Fetches games finished since the last sync (or the last `max` games the first time).
export async function syncLichess(username, { max = 300, token = '', fetchFn = fetch, onProgress } = {}) {
  const user = username.trim().toLowerCase();
  if (!user) throw new Error('Set your Lichess username');
  const since = await getSetting('lichessSince', 0);
  const u = new URL(`${API}/${encodeURIComponent(user)}`);
  u.searchParams.set('max', String(max));
  if (since) u.searchParams.set('since', String(since + 1));
  for (const [k, v] of Object.entries({ pgnInJson: 'true', opening: 'true', clocks: 'false', evals: 'false', finished: 'true', perfType: 'ultraBullet,bullet,blitz,rapid,classical,correspondence' })) u.searchParams.set(k, v);
  if (onProgress) onProgress('Fetching Lichess games…');
  const res = await fetchFn(u.href, { headers: { Accept: 'application/x-ndjson', ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  if (res.status === 404) throw new Error('Lichess user not found');
  if (res.status === 429) throw new Error('Lichess rate limit hit; try again in a minute');
  if (!res.ok) throw new Error(`Lichess error ${res.status}`);
  const text = await res.text();
  let added = 0;
  let newest = since;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const j = JSON.parse(line);
    if (j.variant && j.variant !== 'standard') continue;
    if (!j.pgn) continue;
    const g = lichessGame(j, user);
    newest = Math.max(newest, j.createdAt || 0); // `since` filters on the start time
    if (await getGame(g.id)) continue;
    await putGame(g);
    added++;
  }
  await setSetting('lichessSince', newest);
  return added;
}

// Club games from Lichess for the library: `text` is a game link or a player's name.
// Returns PGN text of finished standard games; for a player, from their latest `max` games.
// Lichess turns away some requests for a player's games with a plain 404, the same answer as
// for an unknown player, so a 404 is checked against the player's profile.
export async function fetchClubPgn(text, { max = 20, token = '', fetchFn = fetch } = {}) {
  const t = text.trim();
  const link = /lichess\.org\/(?:game\/)?(?!@)(\w{8})(?:\w{4})?(?:[/#?]|$)/.exec(t);
  const name = (/lichess\.org\/@\/([\w-]+)/.exec(t) || /^@?([\w-]{2,30})$/.exec(t) || [])[1];
  if (!link && !name) throw new Error('Enter a Lichess game link or a Lichess username');
  const u = new URL(link ? 'https://lichess.org/api/games/export/_ids' : `${API}/${encodeURIComponent(name)}`);
  if (!link) {
    u.searchParams.set('max', String(max));
    u.searchParams.set('finished', 'true');
    u.searchParams.set('perfType', 'ultraBullet,bullet,blitz,rapid,classical,correspondence');
  }
  u.searchParams.set('clocks', 'false');
  u.searchParams.set('evals', 'false');
  const res = await fetchFn(u.href, {
    ...(link ? { method: 'POST', body: link[1] } : {}),
    headers: { Accept: 'application/x-chess-pgn', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (res.status === 404 && name) {
    const profile = await fetchFn(`https://lichess.org/api/user/${encodeURIComponent(name)}`, { headers: { Accept: 'application/json' } });
    throw new Error(profile.ok ? 'Lichess would not send this player\'s games. Paste links to single games, or import a PGN' : 'Lichess user not found');
  }
  if (res.status === 429) throw new Error('Lichess rate limit hit; try again in a minute');
  if (!res.ok) throw new Error(`Lichess error ${res.status}`);
  const pgn = await res.text();
  if (/^\s*</.test(pgn)) throw new Error('Lichess sent a web page instead of the game; try again later');
  const games = splitGames(pgn).filter((g) => {
    const hd = parseHeaders(g);
    return (hd.Variant || 'Standard') === 'Standard' && hd.Result && hd.Result !== '*';
  });
  if (!games.length) throw new Error(link ? 'No finished standard game at that link' : 'No finished standard games for this player');
  return games.join('\n\n');
}
