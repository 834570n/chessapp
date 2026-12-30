// Sync between devices through a secret GitHub gist: one JSON file with your chapters, drill
// progress, games and a few settings. Each sync pulls the gist, merges it with this device,
// saves the result here and pushes it back, so either device can sync at any time.
//
// Merge rules (mergeData, pure):
//  - chapters: a chapter you edited wins over the bundled text, a newer bundled text over an
//    older one, and otherwise the most recently edited copy wins; a deletion (tombstone) wins
//    over any copy edited before it; a library game keeps an engine review from either copy;
//  - drill cards: the copy reviewed (or rescheduled) last wins;
//  - games: union; an analysed copy wins over an unanalysed one;
//  - review log: per day, the larger count; learning path: opening by opening, the last change;
//    training plan: the whole course wins over chosen openings, which add up; finished lessons: union; mistakes from your games: each one's last review;
//    plan log: per day and kind, the larger count; puzzles: everything solved on either; visualization: the levels used last, the best of both; best scores: the higher; opening exams: the higher level; milestones: every mark reached on either; the ladder: for each rating the larger counts; answers on the map: the later; other synced settings: the newer change.
import { mergeRecall } from './lineTree.js';
import { exportBackup, applySynced, writeCount, getSetting, setSetting, SYNCED_SETTINGS, DEVICE_ONLY } from './db.js';
import { loadBundleHashes, textHash } from './repertoire.js';
import { mergeLogs } from './plan.js';
import { isChosen, mergeTraining } from './training.js';
import { mergePuzzles } from './puzzles.js';
import { mergeVision } from './vision.js';
import { mergeBests } from './challenge.js';
import { mergeExams } from './exams.js';
import { mergeMilestones } from './milestones.js';
import { mergeLadder } from './ladder.js';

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

// Picks the better copy of a chapter. `bundles` ([{version, chapters: {id: hash}}]) tells a
// bundled chapter from one you edited: on a new device every bundled chapter has just been
// installed, so its date says nothing. An edit already kept as "(my edits)" doesn't count.
function betterChapter(bundles, ...sides) {
  const kept = new Map(sides.flatMap((s) => s || []).map((c) => [c.id, c.pgn]));
  const rank = (c) => {
    const known = bundles.filter((b) => b.chapters[c.id] && b.chapters[c.id] === textHash(c.pgn)).map((b) => b.version);
    if (known.length) return Math.max(...known);
    return bundles.some((b) => b.chapters[c.id]) && kept.get(`u-${c.id.slice(2)}`) === c.pgn ? 0 : Infinity;
  };
  return (r, x) => {
    const a = rank(r); const b = rank(x);
    return a === b ? (r.updated || 0) > (x.updated || 0) : a > b;
  };
}

// The learning path, opening by opening. `at` is when you last changed an opening; paths saved
// before that was recorded keep the further stage.
export function mergePaths(local = {}, remote = {}) {
  const out = { ...local };
  for (const [id, r] of Object.entries(remote || {})) {
    const l = out[id];
    if (!l || (r.at || 0) > (l.at || 0) || (!r.at && !l.at && r.stage > l.stage)) out[id] = r;
  }
  return out;
}

// `local` wins ties.
export function mergeData(local, remote, { bundles = [] } = {}) {
  const ls = local.settings || {};
  const rs = remote.settings || {};
  const tombstones = { ...(rs.tombstones || {}) };
  for (const [id, t] of Object.entries(ls.tombstones || {})) tombstones[id] = Math.max(t, tombstones[id] || 0);
  const chapters = unionBy(local.chapters, remote.chapters, 'id', betterChapter(bundles, local.chapters, remote.chapters))
    .filter((c) => !(tombstones[c.id] >= (c.updated || 0)))
    .map((c) => withAnalysis(c, local.chapters, remote.chapters));
  const srs = unionBy(local.srs, remote.srs, 'key', (r, x) => stamp(r) > stamp(x) || (stamp(r) === stamp(x) && !!r.seen && !x.seen));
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
  if (ls.training || rs.training) {
    // A copy with progress but no plan of its own is from before there was a choice: it learns the whole course.
    const own = (d, st) => st.training || (d.srs?.length ? {} : null);
    settings.training = mergeTraining(own(local, ls), own(remote, rs));
  }
  if (ls.openingPath || rs.openingPath) {
    // The opening a new device suggested to start with is not a choice, so it adds nothing to an older plan.
    const real = (st) => (isChosen(st.training) && !isChosen(settings.training) ? Object.fromEntries(Object.entries(st.openingPath || {}).filter(([, p]) => p.at)) : st.openingPath || {});
    settings.openingPath = mergePaths(real(ls), real(rs));
  }
  if (ls.lessonsDone || rs.lessonsDone) settings.lessonsDone = { ...rs.lessonsDone, ...ls.lessonsDone };
  if (ls.mistakeCards || rs.mistakeCards) {
    const cards = { ...rs.mistakeCards };
    for (const [id, c] of Object.entries(ls.mistakeCards || {})) if (!cards[id] || stamp(c) >= stamp(cards[id])) cards[id] = c;
    settings.mistakeCards = cards;
  }
  if (ls.planLog || rs.planLog) settings.planLog = mergeLogs(ls.planLog, rs.planLog);
  if (ls.mapRecall || rs.mapRecall) settings.mapRecall = mergeRecall(ls.mapRecall, rs.mapRecall);
  if (ls.puzzleState || rs.puzzleState) settings.puzzleState = mergePuzzles(ls.puzzleState, rs.puzzleState);
  if (ls.visionState || rs.visionState) settings.visionState = mergeVision(ls.visionState, rs.visionState);
  if (ls.exams || rs.exams) settings.exams = mergeExams(ls.exams, rs.exams);
  if (ls.milestones || rs.milestones) settings.milestones = mergeMilestones(ls.milestones, rs.milestones);
  if (ls.ladder || rs.ladder) settings.ladder = mergeLadder(ls.ladder, rs.ladder);
  if (ls.bests || rs.bests) settings.bests = mergeBests(ls.bests, rs.bests);
  return { app: 'chess-study', version: local.version, exportedAt: new Date().toISOString(), chapters, srs, games, settings };
}

// What goes into the gist: no device settings, no explorer cache.
export function syncPayload(data) {
  const settings = {};
  for (const k of SETTING_KEYS) if (data.settings && k in data.settings) settings[k] = data.settings[k];
  return { ...data, settings };
}

// The content of two sync files, without what each device works out for itself: map placements,
// and the due date of a position not practised yet.
const OWN = new Set(['section', 'sectionHash', 'sectionMap', 'exportedAt']);
function content(data) {
  const sorted = (key, v) => (v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).filter((k) => !OWN.has(k) && !(k === 'due' && v.seen === false)).sort().map((k) => [k, v[k]])) : v);
  const byId = (list, id) => [...(list || [])].sort((a, b) => (a[id] < b[id] ? -1 : 1));
  const { chapters, srs, games, settings } = syncPayload(data);
  return JSON.stringify({ chapters: byId(chapters, 'id'), srs: byId(srs, 'key'), games: byId(games, 'id'), settings: { tombstones: {}, settingTimes: {}, reviewLog: {}, ...settings } }, sorted);
}

function client(token, fetchFn) {
  return async (path, opts = {}) => {
    const res = await fetchFn(`https://api.github.com${path}`, {
      ...opts,
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
    });
    if (res.status === 401) throw new Error('GitHub did not accept the token (check it, and that it may create gists)');
    if (res.status === 403 || res.status === 404) throw Object.assign(new Error('The token may not read or write gists: give it the "gist" permission'), { status: res.status });
    if (!res.ok) throw new Error(`GitHub error ${res.status}`);
    return res.json();
  };
}

// Import a backup file into what is already here. Nothing on this device is lost: the rules are
// those of a sync, and chapters you deleted since come back. Settings that belong to a device
// (engine, depth) are only filled in where this device has none. Tokens and sync settings are never
// taken from a file: a file someone sent you could otherwise make this device sync to their account.
export async function importBackup(data, { bundles = null } = {}) {
  if (!data || data.app !== 'chess-study') throw new Error('Not an Off Book backup file');
  const known = bundles || await loadBundleHashes();
  const local = await exportBackup();
  const here = new Set(local.chapters.map((c) => c.id));
  const current = known.at(-1);
  // Chapters of an older bundle that the app no longer has are not yours to restore.
  const retired = (c) => current && !current.chapters[c.id] && known.some((b) => b.chapters[c.id] === textHash(c.pgn));
  const chapters = (data.chapters || []).filter((c) => !retired(c)).map((c) => (here.has(c.id) ? c : { ...c, updated: Date.now() }));
  const { tombstones, bundleVersion, settingTimes, ...theirs } = data.settings || {};
  const merged = mergeData(local, { ...data, chapters, settings: { ...theirs, settingTimes } }, { bundles: known });
  const settings = { ...merged.settings };
  for (const [k, v] of Object.entries(theirs)) if (!SYNCED_SETTINGS.includes(k) && !DEVICE_ONLY.has(k) && !(k in local.settings)) settings[k] = v;
  await applySynced({ ...merged, settings }, Object.keys(settings));
}

// One sync at a time: a second call gets the result of the one that is running.
let running = null;
export function syncNow(options = {}) {
  running ||= sync(options).finally(() => { running = null; });
  return running;
}

async function sync({ token, fetchFn = fetch, onProgress = () => {}, bundles = null } = {}) {
  if (!token) throw new Error('Add a GitHub token first');
  const gh = client(token, fetchFn);
  let id = await getSetting('gistId', '');
  let remote = null;
  onProgress('Looking for your sync file…');
  let g = null;
  // Deleted on GitHub: look for another, or start a new one. Any other failure is no reason to.
  if (id) g = await gh(`/gists/${id}`).catch((e) => { if (e.status !== 404) throw e; id = ''; return null; });
  if (!id) {
    const list = await gh('/gists?per_page=100');
    const hit = list.find((x) => x.description === GIST_DESCRIPTION && x.files && x.files[GIST_FILE]);
    if (hit) { id = hit.id; g = await gh(`/gists/${id}`); }
  }
  if (g) {
    const f = g.files[GIST_FILE];
    if (f) {
      const text = f.truncated ? await (await fetchFn(f.raw_url)).text() : f.content;
      remote = JSON.parse(text);
      if (remote.app !== 'chess-study') throw new Error('The sync file on GitHub is not an Off Book file');
    }
  }
  onProgress('Merging…');
  const known = remote ? bundles || await loadBundleHashes() : [];
  let local; let merged; let changed;
  // An answer saved while this was merging must not be overwritten: merge again with it.
  for (let stored = false; !stored;) {
    const writes = writeCount();
    local = await exportBackup();
    merged = syncPayload(remote ? mergeData(local, remote, { bundles: known }) : local);
    changed = content(merged) !== content(local);
    stored = changed ? await applySynced(merged, SETTING_KEYS, { ifWrites: writes }) : true;
  }
  const files = { [GIST_FILE]: { content: JSON.stringify(merged) } };
  const upload = !remote || content(merged) !== content(remote);
  if (upload) onProgress('Uploading…');
  if (id && upload) await gh(`/gists/${id}`, { method: 'PATCH', body: JSON.stringify({ files }) });
  if (!id) id = (await gh('/gists', { method: 'POST', body: JSON.stringify({ description: GIST_DESCRIPTION, public: false, files }) })).id;
  await setSetting('gistId', id);
  await setSetting('lastDeviceSync', Date.now());
  return { chapters: merged.chapters.length, cards: merged.srs.length, games: merged.games.length, pulled: !!remote, changed };
}
