// Your correspondence games that are still being played: whose move it is and how long is left.
// The app only counts them and links to them. It never looks at their positions, because engine help
// in a running game breaks the rules of both sites; a finished game arrives with the game sync.
import { getSetting, setSetting } from './db.js';

const EVERY = 10 * 60 * 1000;

// One site's answer -> [{url, opponent, mine, moveBy}]: `mine` if it is your move, `moveBy` when the
// move must be made (0 if not known). Exported for tests.
export function chessComOngoing({ games = [] }, user) {
  const name = (url) => (url || '').split('/').pop();
  return games.filter((g) => g.rules === 'chess').map((g) => {
    const color = name(g.white).toLowerCase() === user.trim().toLowerCase() ? 'white' : 'black';
    return { url: g.url, opponent: name(color === 'white' ? g.black : g.white), mine: g.turn === color, moveBy: (g.move_by || 0) * 1000 };
  });
}
export function lichessOngoing({ nowPlaying = [] }, now = Date.now()) {
  return nowPlaying.filter((g) => g.speed === 'correspondence' && (!g.variant || g.variant.key === 'standard'))
    .map((g) => ({ url: `https://lichess.org/${g.fullId || g.gameId}`, opponent: g.opponent?.username || 'Anonymous', mine: !!g.isMyTurn, moveBy: g.secondsLeft ? now + g.secondsLeft * 1000 : 0 }));
}

// Pure. The games waiting for your move, the most urgent first.
export const toMove = (games) => games.filter((g) => g.mine).sort((a, b) => (a.moveBy || Infinity) - (b.moveBy || Infinity));

// "in 5 hours", "in 2 days": how long is left for a move.
export function timeLeft(moveBy, now = Date.now()) {
  const hours = Math.floor((moveBy - now) / 36e5);
  if (hours < 1) return 'within the hour';
  return hours < 48 ? `within ${hours} hour${hours === 1 ? '' : 's'}` : `within ${Math.floor(hours / 24)} days`;
}

export const loadOngoing = async () => (await getSetting('ongoingGames', { games: [] })).games;

// Asks the sites again, at most every ten minutes. Says nothing when it fails: the last answer
// stays. Returns whether anything changed. Chess.com needs only your name, Lichess your token.
export async function refreshOngoing(now = Date.now()) {
  const old = await getSetting('ongoingGames', { at: 0, games: [] });
  const user = await getSetting('chesscomUser', '');
  const token = await getSetting('lichessUser', '') ? await getSetting('lichessToken', '') : '';
  if (now - old.at < EVERY || !navigator.onLine || !(user || token)) return false;
  try {
    const get = async (url, headers) => { const r = await fetch(url, { headers }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
    const games = [
      ...(user ? chessComOngoing(await get(`https://api.chess.com/pub/player/${encodeURIComponent(user.trim().toLowerCase())}/games`, { Accept: 'application/json' }), user) : []),
      ...(token ? lichessOngoing(await get('https://lichess.org/api/account/playing?nb=50', { Authorization: `Bearer ${token}` }), now) : []),
    ];
    await setSetting('ongoingGames', { at: now, games });
    return JSON.stringify(games) !== JSON.stringify(old.games);
  } catch (e) { return false; }
}
