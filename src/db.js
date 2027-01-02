// Local database (IndexedDB). Everything stays on the device.
import { openDB } from 'idb';

// The app's first name. This, the `app` tag in backups and sync files, and the sync file's name and
// description (sync.js) find progress that is already saved, so they never change.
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

// How often anything that syncs was written, so device sync can tell that something changed.
let writes = 0;
export const writeCount = () => writes;

export async function getCached(key) { return (await db()).get('explorer', key); }
export async function putCached(key, value) { return (await db()).put('explorer', value, key); }

export async function getSetting(key, fallback = null) {
  const v = await (await db()).get('settings', key);
  return v === undefined ? fallback : v;
}
// Settings that follow you between devices (device sync). Each change is timestamped in
// 'settingTimes' so the newer one wins.
export const SYNCED_SETTINGS = ['reviewLog', 'dailyGoal', 'focusSections', 'chesscomUser', 'lichessUser', 'syncMonths',
  'explorerSpeeds', 'explorerRatings', 'explorerSource', 'openingPath', 'training', 'lessonsDone', 'mistakeCards', 'planSize', 'planLog', 'puzzleState', 'mapRecall', 'checkpointsSeen', 'bests', 'visionState', 'visionDaily', 'exams', 'milestones', 'ladder'];
// Credentials and per-device bookkeeping never leave the device (backups or sync).
export const DEVICE_ONLY = new Set(['autoSync', 'syncError', 'lichessToken', 'githubToken', 'gistId', 'lastDeviceSync', 'deviationsFor', 'cardsFor', 'ongoingGames', 'xpShown', 'installedOpenings', 'unfinishedLine', 'unfinishedLesson']);

// `stamp: false` saves a value the app made up itself, which must not win over a real choice
// made on another device.
export async function setSetting(key, value, { stamp = true } = {}) {
  if (stamp && SYNCED_SETTINGS.includes(key)) {
    writes++;
    const d = await db();
    const times = (await d.get('settings', 'settingTimes')) || {};
    await d.put('settings', { ...times, [key]: Date.now() }, 'settingTimes');
  }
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
export async function putChapter(ch) { writes++; return (await db()).put('chapters', ch); }
// Deletions are remembered (tombstones) so device sync doesn't bring the chapter back.
export async function deleteChapter(id) {
  writes++;
  const d = await db();
  await d.delete('chapters', id);
  const t = (await d.get('settings', 'tombstones')) || {};
  await d.put('settings', { ...t, [id]: Date.now() }, 'tombstones');
}

// Every drill card. Opening a page asks for them many times over, and reading a few thousand from the
// database takes a tenth of a second each time, so one answer serves for a moment, until a card is
// written, here or in another tab (tabs tell each other).
const CARDS_KEPT = 2000; // ms
let cards = null; // { at, list }
const tabs = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('off-book-cards') : null;
if (tabs) tabs.onmessage = () => { cards = null; };
export async function allSrs() {
  if (!cards || Date.now() - cards.at > CARDS_KEPT || Date.now() < cards.at) cards = { at: Date.now(), list: db().then((d) => d.getAll('srs')) };
  const mine = cards;
  try {
    return (await mine.list).map((c) => ({ ...c }));
  } catch (e) {
    if (cards === mine) cards = null;
    throw e;
  }
}
// Runs a write to the cards; what was read before or during it is not used again.
async function writingCards(write) {
  cards = null;
  try { return await write(); } finally { cards = null; tabs?.postMessage('written'); }
}
export async function getSrs(key) { return (await db()).get('srs', key); }
export async function putSrs(rec) { writes++; return writingCards(async () => (await db()).put('srs', rec)); }
// Many cards in one transaction: one each makes the first start several times slower.
export async function writeSrs(records, deletedKeys = []) {
  if (!records.length && !deletedKeys.length) return;
  writes++;
  await writingCards(async () => {
    const tx = (await db()).transaction('srs', 'readwrite');
    await Promise.all([...records.map((r) => tx.store.put(r)), ...deletedKeys.map((k) => tx.store.delete(k)), tx.done]);
  });
}

export async function allGames() {
  const list = await (await db()).getAll('games');
  return list.sort((a, b) => (b.endTime || 0) - (a.endTime || 0));
}
export async function getGame(id) { return (await db()).get('games', id); }
export async function putGame(g) { writes++; return (await db()).put('games', g); }

export async function exportBackup() {
  const d = await db();
  const data = { app: 'chess-study', version: VERSION, exportedAt: new Date().toISOString() };
  for (const store of ['chapters', 'srs', 'games']) data[store] = await d.getAll(store);
  const settings = {};
  let cursor = await d.transaction('settings').store.openCursor();
  // Tokens are credentials: they stay on the device they were entered on.
  while (cursor) { if (!DEVICE_ONLY.has(cursor.key)) settings[cursor.key] = cursor.value; cursor = await cursor.continue(); }
  data.settings = settings;
  return data;
}

// Device sync and backup import: replace chapters, drill cards and games with the merged set, and write the
// synced settings. Other settings (engine, tokens, bundle version) are left alone.
// With `ifWrites`, only if nothing was written since writeCount() gave that number; returns
// whether the data was stored.
export async function applySynced(data, settingKeys, { ifWrites = null } = {}) {
  const d = await db();
  if (ifWrites !== null && ifWrites !== writes) return false;
  await writingCards(async () => {
    const tx = d.transaction(['chapters', 'srs', 'games', 'settings'], 'readwrite');
    for (const s of ['chapters', 'srs', 'games']) {
      await tx.objectStore(s).clear();
      for (const rec of data[s] || []) await tx.objectStore(s).put(rec);
    }
    for (const k of settingKeys) if (data.settings && k in data.settings) await tx.objectStore('settings').put(data.settings[k], k);
    await tx.objectStore('settings').delete('cardsFor'); // these cards may come from another version
    await tx.done;
  });
  return true;
}

export async function wipeAll() {
  writes++;
  const d = await db();
  await writingCards(async () => { for (const s of ['chapters', 'srs', 'games', 'settings', 'explorer']) await d.clear(s); });
}
