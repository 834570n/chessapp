// Seeding bundled PGNs, chapter management, and the FEN index used by the deviation finder.
import { Chess } from 'chess.js';
import { parsePgnFile, splitGames, parseHeaders, parseGame, fenKey, walkTree, toPgn, mergeLine, START_FEN } from './pgn.js';
import { allChapters, putChapter, chaptersBySet, getChapter, getSetting, setSetting, deleteChapter } from './db.js';

// Sets: 'white' and 'black' (your repertoire, drilled), 'plans' (ideas, plans and annotated
// games), 'fundamentals' (main lines and ideas of the common openings) and 'library' (games).
const BUNDLES = [
  { file: 'data/repertoire_white.pgn', set: 'white' },
  { file: 'data/repertoire_black.pgn', set: 'black' },
  { file: 'data/plans.pgn', set: 'plans' },
  { file: 'data/fundamentals.pgn', set: 'fundamentals' },
  { file: 'data/gm_starter.pgn', set: 'library' },
];
// 2: reorganized by the Opening Map; King's Indian repertoire and fundamentals added.
export const BUNDLE_VERSION = 2;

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

const bundleId = (set, event) => `b-${set}-${slug(event)}`;

export async function seedIfNeeded(force = false, { fetchText = fetchBundleText } = {}) {
  const seeded = await getSetting('bundleVersion', 0);
  if (seeded >= BUNDLE_VERSION && !force) return false;
  // Fetch everything first, so nothing is changed unless all files arrived.
  const texts = [];
  for (const b of BUNDLES) texts.push(await fetchText(b.file));
  if (seeded === 1) {
    const manifest = JSON.parse(await fetchText('data/bundle-v1.json'));
    // An old copy of a bundled file would bring the version 1 chapters straight back.
    const stale = BUNDLES.some((b, i) => splitGames(texts[i]).some((g) => bundleId(b.set, parseHeaders(g).Event || '') in manifest));
    if (stale) throw new Error('The app received an outdated copy of its repertoire files. Reopen it while online to finish the update.');
    await retireV1Chapters(manifest);
  }
  for (let i = 0; i < BUNDLES.length; i++) await importPgnText(texts[i], BUNDLES[i].set, { prefix: 'b' });
  await setSetting('bundleVersion', BUNDLE_VERSION);
  return true;
}

// Version 1 chapters were reorganized in version 2 (split, renamed, moved). Untouched ones are
// removed (every move and note is in the new chapters); edited ones become the player's own
// chapters so no edit is lost. Drill progress is stored per position, so it carries over.
async function retireV1Chapters(manifest) {
  for (const ch of await allChapters()) {
    if (!(ch.id in manifest)) continue;
    if (textHash(ch.pgn) !== manifest[ch.id]) {
      await putChapter({ ...ch, id: `u-${ch.id.slice(2)}`, name: `${ch.name} (my edits)`, updated: Date.now() });
    }
    await deleteChapter(ch.id);
  }
}

// Import PGN text as chapters into a set. Returns number of chapters added/updated.
export async function importPgnText(text, set, { prefix = 'u' } = {}) {
  const games = splitGames(text);
  const existing = await chaptersBySet(set);
  let order = existing.length;
  let n = 0;
  for (const g of games) {
    const headers = parseHeaders(g);
    const name = headers.Event && headers.Event !== '?' ? headers.Event
      : `${headers.White || '?'} - ${headers.Black || '?'}${headers.Date ? ` (${headers.Date.slice(0, 4)})` : ''}`;
    const orientation = headers.Orientation || (set === 'black' ? 'black' : 'white');
    // Repertoire and plan chapters are matched by name, so re-importing a chapter replaces it
    // whether it came from the bundled files or an earlier import.
    const libId = `${prefix}-lib-${slug(`${headers.White}-${headers.Black}-${headers.Date}-${headers.Event}`)}-${n}`;
    const prev = set === 'library' ? existing.find((c) => c.id === libId) : existing.find((c) => c.name === name);
    const id = prev ? prev.id : set === 'library' ? libId : `${prefix}-${set}-${slug(name)}`;
    await putChapter({
      id, set, name, orientation, pgn: g.trim() + '\n',
      kind: chapterKind(set, name),
      order: prev ? prev.order : order++,
      headers: { White: headers.White, Black: headers.Black, Date: headers.Date, ECO: headers.ECO, Event: headers.Event, Result: headers.Result, Section: headers.Section },
      updated: Date.now(),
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
