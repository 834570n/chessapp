// Sync between devices through a secret GitHub gist: one JSON file with your chapters, drill
// progress, games and a few settings. Each sync pulls the gist, merges it with this device,
// saves the result here and pushes it back, so either device can sync at any time.
//
// Merge rules (mergeData, pure):
//  - chapters: the most recently edited copy wins; a deletion (tombstone) wins over any copy
//    edited before it; a library game keeps an engine review from either copy;
//  - drill cards: the copy reviewed (or rescheduled) last wins;
//  - games: union; an analysed copy wins over an unanalysed one;
//  - review log: per day, the larger count; other synced settings: the newer change.
import { exportBackup, applySynced, getSetting, setSetting, SYNCED_SETTINGS } from './db.js';

export const GIST_FILE = 'chess-study-sync.json';
export const GIST_DESCRIPTION = 'Chess Study sync (written by the app; do not edit)';
const SETTING_KEYS = [...SYNCED_SETTINGS, 'tombstones', 'settingTimes'];

const stamp = (c) => Math.max(c.lastReview || 0, c.edited || 0);

function unionBy(a, b, key, better) {
  const m = new Map();
  for (const r of a || []) m.set(r[key], r);
  for (const r of b || []) { const x = m.get(r[key]); if (!x || better(r, x)) m.set(r[key], r); }
  return [...m.values()];
}

// A library game's engine review counts on either device, as long as the moves are the same.
function withAnalysis(c, ...sides) {
  if (c.analysis || c.set !== 'library') return c;
  for (const list of sides) {
    const x = (list || []).find((y) => y.id === c.id && y.analysis && y.pgn === c.pgn);
    if (x) return { ...c, analysis: x.analysis };
  }
  return c;
}

// `local` wins ties.
export function mergeData(local, remote) {
  const ls = local.settings || {};
  const rs = remote.settings || {};
  const tombstones = { ...(rs.tombstones || {}) };
  for (const [id, t] of Object.entries(ls.tombstones || {})) tombstones[id] = Math.max(t, tombstones[id] || 0);
  const chapters = unionBy(local.chapters, remote.chapters, 'id', (r, x) => (r.updated || 0) > (x.updated || 0))
    .filter((c) => !(tombstones[c.id] >= (c.updated || 0)))
    .map((c) => withAnalysis(c, local.chapters, remote.chapters));
  const srs = unionBy(local.srs, remote.srs, 'key', (r, x) => stamp(r) > stamp(x));
  const games = unionBy(local.games, remote.games, 'id', (r, x) => (!!r.analysis && !x.analysis) || (!!r.deviation && !x.deviation && !x.analysis));
  const lt = ls.settingTimes || {};
  const rt = rs.settingTimes || {};
  const settings = { tombstones, settingTimes: {} };
  for (const k of SYNCED_SETTINGS) {
    const useRemote = k in rs && (!(k in ls) || (rt[k] || 0) > (lt[k] || 0));
    if (useRemote) { settings[k] = rs[k]; if (rt[k]) settings.settingTimes[k] = rt[k]; } else if (k in ls) { settings[k] = ls[k]; if (lt[k]) settings.settingTimes[k] = lt[k]; }
  }
  const log = { ...(rs.reviewLog || {}) };
  for (const [day, n] of Object.entries(ls.reviewLog || {})) log[day] = Math.max(n, log[day] || 0);
  settings.reviewLog = log;
  return { app: 'chess-study', version: local.version, exportedAt: new Date().toISOString(), chapters, srs, games, settings };
}

// What goes into the gist: no device settings, no explorer cache.
export function syncPayload(data) {
  const settings = {};
  for (const k of SETTING_KEYS) if (data.settings && k in data.settings) settings[k] = data.settings[k];
  return { ...data, settings };
}

function client(token, fetchFn) {
  return async (path, opts = {}) => {
    const res = await fetchFn(`https://api.github.com${path}`, {
      ...opts,
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
    });
    if (res.status === 401) throw new Error('GitHub did not accept the token (check it, and that it may create gists)');
    if (res.status === 403 || res.status === 404) throw new Error('The token may not read or write gists: give it the "gist" permission');
    if (!res.ok) throw new Error(`GitHub error ${res.status}`);
    return res.json();
  };
}

export async function syncNow({ token, fetchFn = fetch, onProgress = () => {} } = {}) {
  if (!token) throw new Error('Add a GitHub token first');
  const gh = client(token, fetchFn);
  let id = await getSetting('gistId', '');
  let remote = null;
  onProgress('Looking for your sync file…');
  if (!id) {
    const list = await gh('/gists?per_page=100');
    const hit = list.find((g) => g.description === GIST_DESCRIPTION && g.files && g.files[GIST_FILE]);
    if (hit) id = hit.id;
  }
  if (id) {
    let g;
    try { g = await gh(`/gists/${id}`); } catch (e) { g = null; id = ''; } // deleted on GitHub: start a new one
    const f = g && g.files[GIST_FILE];
    if (f) {
      const text = f.truncated ? await (await fetchFn(f.raw_url)).text() : f.content;
      remote = JSON.parse(text);
      if (remote.app !== 'chess-study') throw new Error('The sync file on GitHub is not a Chess Study file');
    }
  }
  onProgress('Merging…');
  const local = await exportBackup();
  const merged = syncPayload(remote ? mergeData(local, remote) : local);
  await applySynced(merged, SETTING_KEYS);
  onProgress('Uploading…');
  const files = { [GIST_FILE]: { content: JSON.stringify(merged) } };
  if (id) await gh(`/gists/${id}`, { method: 'PATCH', body: JSON.stringify({ files }) });
  else id = (await gh('/gists', { method: 'POST', body: JSON.stringify({ description: GIST_DESCRIPTION, public: false, files }) })).id;
  await setSetting('gistId', id);
  await setSetting('lastDeviceSync', Date.now());
  return { chapters: merged.chapters.length, cards: merged.srs.length, games: merged.games.length, pulled: !!remote };
}
