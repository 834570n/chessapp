// Seeding bundled PGNs, chapter management, and the FEN index used by the deviation finder.
import { Chess } from 'chess.js';
import { parsePgnFile, splitGames, parseHeaders, parseGame, fenKey, walkTree, toPgn, mergeLine, START_FEN } from './pgn.js';
import { RETIRED } from './retired.js';
import { WHOLE_COURSE, covers, unit, unitOf } from './path.js';
import { chapterSection } from './sectionIndex.js';
import { allChapters, putChapter, chaptersBySet, getChapter, getSetting, setSetting, deleteChapter } from './db.js';

// Sets: 'white' and 'black' (your repertoire, drilled), 'plans' (ideas, plans and annotated
// games), 'fundamentals' (main lines and ideas of the common openings) and 'library' (games).
export const BUNDLES = [
  { file: 'data/repertoire_white.pgn', set: 'white' },
  { file: 'data/repertoire_black.pgn', set: 'black' },
  // Openings that are a choice beside those two (`optional` in path.js): only who picks one gets its chapters.
  { file: 'data/choices_white.pgn', set: 'white' },
  { file: 'data/choices_black.pgn', set: 'black' },
  { file: 'data/plans.pgn', set: 'plans' },
  { file: 'data/fundamentals.pgn', set: 'fundamentals' },
  { file: 'data/gm_starter.pgn', set: 'library' },
  { file: 'data/gm_kid.pgn', set: 'library' },
];
// 2: reorganized by the Opening Map; King's Indian repertoire and fundamentals added.
// 3: masters' moves in the Jobava and Italian plan lines; King's Indian master games.
// 4: line corrections (King's Indian, French, Alapin, Caro-Kann), chapters for rare replies and
//    first moves, and notes that name chapters instead of old codes.
// 5: a plain reason for the first moves of the main openings; chapter notes moved off the moves.
// 6: chapters for quiet second moves and slow first moves as Black, and for Black's odd replies
//    in the Italian.
// 7: wrong or overstated notes corrected after checking every line again.
// 8: chapters for the Fried Liver (4.Ng5) and Dubov's gambit (4.c3, 5.d4, 6.b4).
// 9: more replies to the Italian: after 4.d3, and early mistakes on moves 3 and 4.
// 10: more replies to the King's Indian: e3 instead of e4, early d5, and early bishop moves.
// 11: more replies in every other opening, for both colours, so that common club moves have an answer.
// 12: every move of yours checked again with Stockfish and master games; about 30 weak ones replaced.
// 13: notes that only named a move now say why it is good.
// 14: three openings that are a choice: the London System, the Caro-Kann and the Queen's Gambit Declined.
export const BUNDLE_VERSION = 14;

export function chapterKind(set, name) {
  if (set === 'library') return 'game';
  if (/model game|your game|my game/i.test(name)) return 'game';
  if (set === 'plans') return 'plan';
  if (set === 'fundamentals') return 'fundamental';
  return 'repertoire';
}

function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60); }

// 'no-cache': always check with the server. Browsers (and GitHub Pages' 10-minute cache) can
// otherwise hand back the previous version of a file right after an update.
const fetchBundleText = async (file) => {
  const res = await fetch(file, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Could not load ${file} (${res.status})`);
  return res.text();
};

// Fingerprints of every bundle so far, oldest first: [{version, chapters: {id: hash}}].
export async function loadBundleHashes({ fetchText = fetchBundleText } = {}) {
  const out = [];
  for (let v = 1; v <= BUNDLE_VERSION; v++) {
    const chapters = JSON.parse(await fetchText(v < BUNDLE_VERSION ? `data/bundle-v${v}.json` : 'data/bundle.json'));
    out.push({ version: v, chapters: v < BUNDLE_VERSION ? chapters : chapters.chapters });
  }
  return out;
}

const chapterName = (headers) => (headers.Event && headers.Event !== '?' ? headers.Event
  : `${headers.White || '?'} - ${headers.Black || '?'}${headers.Date ? ` (${headers.Date.slice(0, 4)})` : ''}`);
const libraryId = (prefix, headers, n) => `${prefix}-lib-${slug(`${headers.White}-${headers.Black}-${headers.Date}-${headers.Event}`)}-${n}`;

// The chapters a bundled file installs: [{id, pgn}], with the ids and stored text the app uses.
export function bundleEntries(text, set) {
  return splitGames(text).map((g, n) => {
    const headers = parseHeaders(g);
    const name = chapterName(headers);
    return { id: set === 'library' ? libraryId('b', headers, n) : `b-${set}-${slug(name)}`, set, name, pgn: g.trim() + '\n' };
  });
}

// The date of chapters installed on a new device: older than anything done on another device.
const FIRST_INSTALL = 1;

// A game of one person's own, in the bundle since it was their app alone. It stays where it is installed,
// and nobody else gets it.
const PERSONAL = new Set(['b-plans-my-game-jobava-london-annotated']);

// Whether a bundled chapter is for someone who learns these openings (path.js ids). Who takes the whole course has
// everything but the repertoire of the optional openings they did not add. The
// basics of every opening and the famous games are for everyone.
function isFor({ whole, openings }, entry) {
  if (PERSONAL.has(entry.id)) return false;
  if (entry.set === 'fundamentals' || (whole && !['white', 'black'].includes(entry.set))) return true;
  if (entry.file === 'data/gm_kid.pgn') return openings.includes('kid');
  if (entry.set === 'library') return true;
  if (entry.set === 'plans') return covers(openings, chapterSection(entry));
  return openings.includes(unitOf(entry.set, chapterSection(entry)).id);
}

// Which openings a player learns: {whole, openings, record}. Without a choice it is the whole course, as for everyone
// who began before there was one. `record` is what 'installedOpenings' says once they are installed: null for the whole
// course with nothing added. The choice is kept in the setting 'training' (src/training.js).
async function chosenOpenings() {
  const t = await getSetting('training', null);
  if (t?.plan === 'chosen') return { whole: false, openings: t.openings, record: t.openings };
  const more = (t?.openings || []).filter((id) => unit(id)?.optional);
  const openings = [...WHOLE_COURSE, ...more];
  return { whole: true, openings, record: more.length ? openings : null };
}

// Bundled chapters change between versions. data/bundle.json fingerprints the current
// bundle, and data/bundle-v<N>.json each earlier one, so an upgrade can tell which chapters
// the player edited:
//  - edited, and the bundle left it alone: kept exactly as the player has it;
//  - edited, and the bundle changed or removed it: the player's version is kept as
//    "<name> (my edits)" next to the new one;
//  - not edited: replaced (or removed, if the bundle dropped it).
// Drill progress is stored per position, so it carries over either way.
//
// Only the chapters of the openings a player chose are installed. 'installedOpenings' says which those are on
// this device (nothing saved: the whole course), so that openings added later, here or by device sync, are filled in.
export async function seedIfNeeded(force = false, { fetchText = fetchBundleText } = {}) {
  const seeded = await getSetting('bundleVersion', 0);
  const choice = await chosenOpenings();
  const installed = await getSetting('installedOpenings', null);
  const lacking = (!!installed && !choice.record) || choice.openings.some((id) => !(installed || WHOLE_COURSE).includes(id));
  if (seeded >= BUNDLE_VERSION && !force && !lacking) return false;
  // Fetch everything first, so nothing is changed unless all files arrived.
  const texts = [];
  for (const b of BUNDLES) texts.push(await fetchText(b.file));
  const current = JSON.parse(await fetchText('data/bundle.json'));
  const entries = BUNDLES.flatMap((b, i) => bundleEntries(texts[i], b.set).map((e) => ({ ...e, file: b.file })));
  // An old copy of any file would quietly bring old chapters back.
  if (current.version !== BUNDLE_VERSION || entries.some((e) => current.chapters[e.id] !== textHash(e.pgn))) {
    throw new Error('The app received an outdated copy of its repertoire files. Reopen it while online to finish the update.');
  }
  const here = new Map((await allChapters()).map((c) => [c.id, c]));
  const wanted = entries.filter((e) => here.has(e.id) || isFor(choice, e));
  const install = async (list, updated) => {
    const ids = new Set(list.map((e) => e.id));
    const skip = new Set(entries.filter((e) => !ids.has(e.id)).map((e) => e.id));
    for (let i = 0; i < BUNDLES.length; i++) await importPgnText(texts[i], BUNDLES[i].set, { prefix: 'b', skip, updated });
  };
  const finish = async () => {
    if (choice.record || installed) await setSetting('installedOpenings', choice.record);
    await setSetting('bundleVersion', BUNDLE_VERSION);
    return true;
  };
  if (seeded >= BUNDLE_VERSION && !force) {
    await install(await lackingChapters(wanted, current, here, fetchText), FIRST_INSTALL);
    return finish();
  }
  let keep = new Set();
  if (seeded) {
    const old = seeded >= BUNDLE_VERSION ? current.chapters : JSON.parse(await fetchText(`data/bundle-v${seeded}.json`));
    keep = await retireOldChapters(old, new Map(entries.map((e) => [e.id, e.pgn])), { restore: force });
  }
  await install(wanted.filter((e) => !keep.has(e.id)), seeded ? Date.now() : FIRST_INSTALL);
  if (seeded && seeded < 12) await dropRetiredMoves();
  return finish();
}

// The chapters to fill in when openings were added on a device that is otherwise up to date: those that are
// missing, and those that device sync brought in the text of an older version. Never one you deleted, edited, or
// have your own chapter by the same name of.
async function lackingChapters(wanted, current, here, fetchText) {
  const older = (await loadBundleHashes({ fetchText })).slice(0, -1);
  const deleted = await getSetting('tombstones', {});
  const names = new Set([...here.values()].filter((c) => c.set !== 'library').map((c) => `${c.set} ${c.name}`));
  return wanted.filter((e) => {
    const ch = here.get(e.id);
    if (!ch) return !deleted[e.id] && !names.has(`${e.set} ${e.name}`);
    const hash = textHash(ch.pgn);
    return hash !== current.chapters[e.id] && older.some((b) => b.chapters[e.id] === hash);
  });
}

// Learning a line saves the moves your chapters lack in a chapter of its own ("Guide: …", "Lines:
// …"). Takes the moves the lessons no longer teach out of those, or both answers would stay.
async function dropRetiredMoves() {
  const retired = { white: new Set(RETIRED.white), black: new Set(RETIRED.black) };
  for (const ch of await allChapters()) {
    if (!/^u-(white|black)-(guide|lines)-/.test(ch.id)) continue;
    const { headers, root } = parseGame(ch.pgn);
    let changed = false;
    walkTree(root, (n) => {
      if (!n.children.length || n.fen.split(' ')[1] !== ch.orientation[0]) return;
      const at = textHash(fenKey(n.fen));
      const left = n.children.filter((c) => !retired[ch.orientation].has(at + c.uci));
      if (left.length !== n.children.length) { n.children = left; changed = true; }
    });
    if (changed) await saveChapterTree(ch, headers, root);
  }
}

// Returns the ids of edited chapters to leave as they are. `restore` (Settings > Reload
// bundled files) puts the bundled text back everywhere, still keeping edits as copies.
async function retireOldChapters(old, next, { restore = false } = {}) {
  const keep = new Set();
  for (const ch of await allChapters()) {
    if (!(ch.id in old)) continue;
    const nextText = next.get(ch.id);
    const hash = textHash(ch.pgn);
    // Already the new text (device sync can bring it before this device upgrades): not an edit.
    const edited = hash !== old[ch.id] && !(nextText !== undefined && hash === textHash(nextText));
    const changed = nextText === undefined || textHash(nextText) !== old[ch.id];
    if (edited && !changed && !restore) { keep.add(ch.id); continue; }
    if (edited) await putChapter({ ...ch, id: `u-${ch.id.slice(2)}`, name: `${ch.name} (my edits)`, updated: Date.now() });
    if (nextText === undefined || edited) await deleteChapter(ch.id);
  }
  return keep;
}

// Import PGN text as chapters into a set. Library games can be marked `level: 'club'`; the
// others count as master games. Returns number of chapters added/updated.
export async function importPgnText(text, set, { prefix = 'u', skip = new Set(), level = null, updated = Date.now() } = {}) {
  const games = splitGames(text);
  const existing = await chaptersBySet(set);
  let order = existing.length;
  let n = 0;
  for (const g of games) {
    const headers = parseHeaders(g);
    const name = chapterName(headers);
    const orientation = headers.Orientation || (set === 'black' ? 'black' : 'white');
    // Repertoire and plan chapters are matched by name, so re-importing a chapter replaces it
    // whether it came from the bundled files or an earlier import.
    const libId = libraryId(prefix, headers, n);
    const prev = set === 'library' ? existing.find((c) => c.id === libId) : existing.find((c) => c.name === name);
    const id = prev ? prev.id : set === 'library' ? libId : `${prefix}-${set}-${slug(name)}`;
    if (skip.has(id)) { n++; continue; }
    const pgn = g.trim() + '\n';
    const lv = level || (prev && prev.level);
    await putChapter({
      id, set, name, orientation, pgn,
      ...(lv ? { level: lv } : {}),
      ...(prev && prev.analysis && prev.pgn === pgn ? { analysis: prev.analysis } : {}),
      kind: chapterKind(set, name),
      order: prev ? prev.order : order++,
      headers: { White: headers.White, Black: headers.Black, Date: headers.Date, ECO: headers.ECO, Event: headers.Event, Result: headers.Result, Section: headers.Section },
      updated: prev && prev.pgn === pgn ? prev.updated : updated, // the same text is not a change
    });
    n++;
  }
  return n;
}

// Save an edited tree back into its chapter.
export async function saveChapterTree(chapter, headers, root) {
  const pgn = toPgn(headers, root);
  await putChapter({ ...chapter, pgn, updated: Date.now() });
}

// Index of repertoire positions for one color.
// key -> { mine: Map(uci -> san) when it's my move, theirs: Set(uci) known opponent replies, chapterId, name, fen }
export async function repertoireIndex(color) {
  const chapters = (await allChapters()).filter((c) => c.kind === 'repertoire' && c.orientation === color);
  const myTurn = color === 'white' ? 'w' : 'b';
  const idx = new Map();
  for (const ch of chapters) {
    const { root } = parseGame(ch.pgn);
    walkTree(root, (n) => {
      if (!n.children.length) {
        const k = fenKey(n.fen);
        if (!idx.has(k)) idx.set(k, { moves: new Map(), mine: n.fen.split(' ')[1] === myTurn, chapterId: ch.id, name: ch.name, fen: n.fen, leaf: true });
        return;
      }
      const k = fenKey(n.fen);
      let e = idx.get(k);
      if (!e) { e = { moves: new Map(), mine: n.fen.split(' ')[1] === myTurn, chapterId: ch.id, name: ch.name, fen: n.fen }; idx.set(k, e); }
      e.leaf = false;
      for (const c of n.children) e.moves.set(c.uci, c.san);
    });
  }
  return idx;
}

export { parsePgnFile };

// A new, empty chapter in a set ('white' | 'black' | 'plans'), optionally from a set-up position.
// `moves` (movetext such as "1. e4 e5 2. Nf3") starts the chapter with those moves.
export async function createChapter(set, name, { fen = null, moves = '' } = {}) {
  name = name.trim();
  if (!name) throw new Error('Give the chapter a name');
  const existing = await chaptersBySet(set);
  if (existing.some((c) => c.name === name)) throw new Error(`A chapter called "${name}" already exists`);
  const orientation = set === 'black' ? 'black' : 'white';
  const headers = { Event: name, Result: '*', Orientation: orientation };
  if (fen && fen !== START_FEN) { headers.SetUp = '1'; headers.FEN = fen; }
  let id = `u-${set}-${slug(name)}`;
  if (existing.some((c) => c.id === id)) id = `${id}-${Date.now().toString(36)}`;
  const ch = {
    id, set, name, orientation, kind: chapterKind(set, name),
    pgn: toPgn(headers, parseGame(`${Object.entries(headers).map(([k, v]) => `[${k} "${v}"]`).join('\n')}\n\n${moves} *`).root),
    order: existing.length, headers: { Event: name, Result: '*' }, updated: Date.now(),
  };
  await putChapter(ch);
  return ch;
}

// Merge the moves of `lineRoot` into a chapter and save it.
// Returns {added, endFen}, or null if the line starts somewhere the chapter never reaches.
export async function addLineToChapter(chapterId, lineRoot) {
  const ch = await getChapter(chapterId);
  if (!ch) throw new Error('Chapter not found');
  const { headers, root } = parseGame(ch.pgn);
  const end = mergeLine(root, lineRoot);
  if (!end) return null;
  let added = 0;
  walkTree(root, (n) => { if (n.added) added++; });
  await saveChapterTree(ch, headers, root);
  return { added, endFen: end.fen };
}

// Read pasted text as a FEN or as PGN movetext. Returns {root, headers}.
export function readPosition(text) {
  const t = text.trim();
  if (/^[1-8pnbrqkPNBRQK]+(\/[1-8pnbrqkPNBRQK]+){7}\s+[wb]\b/.test(t)) {
    const fields = t.split(/\s+/);
    while (fields.length < 6) fields.push(['w', '-', '-', '0', '1'][fields.length - 1]);
    const fen = new Chess(fields.slice(0, 6).join(' ')).fen(); // throws on an impossible position
    return parseGame(`[SetUp "1"]\n[FEN "${fen}"]\n\n*`);
  }
  const g = parseGame(/(\*|1-0|0-1|1\/2-1\/2)\s*$/.test(t) ? t : `${t} *`);
  if (!g.root.children.length && !g.headers.FEN) throw new Error('Paste a FEN or PGN moves');
  return g;
}

// Every repertoire chapter of one colour merged into a single tree (chapters that start
// from a set-up position the others never reach are left out).
export async function mergedRepertoire(color) {
  const root = parseGame('*').root;
  for (const ch of (await allChapters()).filter((c) => c.kind === 'repertoire' && c.orientation === color)) {
    mergeLine(root, parseGame(ch.pgn).root);
  }
  walkTree(root, (n) => { n.added = false; });
  return root;
}

// Short stable fingerprint of a text (FNV-1a, 32 bit), used to tell whether a bundled chapter
// was edited on this device.
export function textHash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
