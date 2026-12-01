// Local database (IndexedDB). Everything stays on the device.
import { openDB } from 'idb';

const DB_NAME = 'chess-study';
const VERSION = 2;

let dbp = null;
export function db() {
  if (!dbp) {
    dbp = openDB(DB_NAME, VERSION, {
      upgrade(d, oldVersion) {
        if (oldVersion < 1) createV1(d);
        // explorer: cached opening-explorer answers, key `${source}|${filters}|${fenKey}` -> {at, data}
        if (oldVersion < 2) d.createObjectStore('explorer');
      },
    });
  }
  return dbp;
}

function createV1(d) {
  // chapters: {id, set: 'white'|'black'|'plans'|'library'|'mine', kind, name, pgn, orientation, order}
  const ch = d.createObjectStore('chapters', { keyPath: 'id' });
  ch.createIndex('set', 'set');
  // srs: {key (fenKey), chapterId, color, uci, san, due, interval, ease, reps, lapses}
  d.createObjectStore('srs', { keyPath: 'key' });
  // games: {id (url), pgn, white, black, myColor, result, timeClass, endTime, deviation, analysis}
  const g = d.createObjectStore('games', { keyPath: 'id' });
  g.createIndex('endTime', 'endTime');
  d.createObjectStore('settings');
}

export async function getCached(key) { return (await db()).get('explorer', key); }
export async function putCached(key, value) { return (await db()).put('explorer', value, key); }

export async function getSetting(key, fallback = null) {
  const v = await (await db()).get('settings', key);
  return v === undefined ? fallback : v;
}
export async function setSetting(key, value) {
  return (await db()).put('settings', value, key);
}

export async function allChapters() {
  const list = await (await db()).getAll('chapters');
  return list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}
export async function chaptersBySet(set) {
  const list = await (await db()).getAllFromIndex('chapters', 'set', set);
  return list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}
export async function getChapter(id) { return (await db()).get('chapters', id); }
export async function putChapter(ch) { return (await db()).put('chapters', ch); }
export async function deleteChapter(id) { return (await db()).delete('chapters', id); }

export async function allSrs() { return (await db()).getAll('srs'); }
export async function getSrs(key) { return (await db()).get('srs', key); }
export async function putSrs(rec) { return (await db()).put('srs', rec); }
export async function deleteSrs(key) { return (await db()).delete('srs', key); }

export async function allGames() {
  const list = await (await db()).getAll('games');
  return list.sort((a, b) => (b.endTime || 0) - (a.endTime || 0));
}
export async function getGame(id) { return (await db()).get('games', id); }
export async function putGame(g) { return (await db()).put('games', g); }

export async function exportBackup() {
  const d = await db();
  const data = { app: 'chess-study', version: VERSION, exportedAt: new Date().toISOString() };
  for (const store of ['chapters', 'srs', 'games']) data[store] = await d.getAll(store);
  const settings = {};
  let cursor = await d.transaction('settings').store.openCursor();
  // The Lichess token is a credential: it stays on the device it was entered on.
  while (cursor) { if (cursor.key !== 'lichessToken') settings[cursor.key] = cursor.value; cursor = await cursor.continue(); }
  data.settings = settings;
  return data;
}

export async function importBackup(data, { merge = true } = {}) {
  if (!data || data.app !== 'chess-study') throw new Error('Not a Chess Study backup file');
  const d = await db();
  const tx = d.transaction(['chapters', 'srs', 'games', 'settings'], 'readwrite');
  if (!merge) for (const s of ['chapters', 'srs', 'games', 'settings']) await tx.objectStore(s).clear();
  for (const s of ['chapters', 'srs', 'games']) for (const rec of data[s] || []) await tx.objectStore(s).put(rec);
  for (const [k, v] of Object.entries(data.settings || {})) await tx.objectStore('settings').put(v, k);
  await tx.done;
}

export async function wipeAll() {
  const d = await db();
  for (const s of ['chapters', 'srs', 'games', 'settings', 'explorer']) await d.clear(s);
}
