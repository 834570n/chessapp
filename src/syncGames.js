// Fetches your new games from Chess.com and Lichess, and compares them with your repertoire.
import { allGames, getSetting, setSetting } from './db.js';
import { syncChessCom, refreshDeviations } from './chesscom.js';
import { syncLichess } from './lichess.js';
import { invalidateLocalExplorer } from './explorer.js';

// Returns {added, failed}: one site failing does not hold back the games from the other.
export async function syncGames({ user, lichess, months, onProgress = () => {} }) {
  const before = (await allGames()).length;
  const failed = [];
  const from = async (site, sync) => { try { await sync(); } catch (e) { failed.push(`${site}: ${e.message}`); } };
  if (user) await from('Chess.com', () => syncChessCom(user, { months, onProgress }));
  if (lichess) await from('Lichess', async () => syncLichess(lichess, { token: await getSetting('lichessToken', ''), onProgress }));
  const added = (await allGames()).length - before;
  onProgress('Comparing with your repertoire…');
  await refreshDeviations();
  invalidateLocalExplorer('mine');
  if (failed.length < (user ? 1 : 0) + (lichess ? 1 : 0)) await setSetting('lastSync', Date.now());
  return { added, failed };
}

const EVERY = 30 * 60 * 1000;
let running = false;

// The same without being asked, for the Today page: only if you have synced before, and at most
// every half hour. Says nothing when it fails. Returns the number of new games.
export async function syncGamesQuietly(now = Date.now()) {
  const last = await getSetting('lastSync', 0);
  const [user, lichess] = [await getSetting('chesscomUser', ''), await getSetting('lichessUser', '')];
  if (running || !last || now - last < EVERY || !navigator.onLine || !(user || lichess)) return 0;
  running = true;
  try { return (await syncGames({ user, lichess, months: 1 })).added; } catch (e) { return 0; } finally { running = false; }
}
