// Seeding bundled PGNs, chapter management, and the FEN index used by the deviation finder.
import { Chess } from 'chess.js';
import { parsePgnFile, splitGames, parseHeaders, parseGame, fenKey, walkTree, toPgn, mergeLine, START_FEN } from './pgn.js';
import { allChapters, putChapter, chaptersBySet, getChapter, getSetting, setSetting } from './db.js';

const BUNDLES = [
  { file: 'data/repertoire_white.pgn', set: 'white' },
  { file: 'data/repertoire_black.pgn', set: 'black' },
  { file: 'data/plans.pgn', set: 'plans' },
  { file: 'data/gm_starter.pgn', set: 'library' },
];
export const BUNDLE_VERSION = 1;

export function chapterKind(set, name) {
  if (set === 'plans') return 'plan';
  if (set === 'library') return 'game';
  if (/model game|your game/i.test(name)) return 'game';
  return 'repertoire';
}

function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60); }

export async function seedIfNeeded(force = false) {
  const seeded = await getSetting('bundleVersion', 0);
  if (seeded >= BUNDLE_VERSION && !force) return false;
  for (const b of BUNDLES) {
    const text = await (await fetch(b.file)).text();
    await importPgnText(text, b.set, { prefix: 'b' });
  }
  await setSetting('bundleVersion', BUNDLE_VERSION);
  return true;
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
      headers: { White: headers.White, Black: headers.Black, Date: headers.Date, ECO: headers.ECO, Event: headers.Event, Result: headers.Result },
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
export async function createChapter(set, name, { fen = null } = {}) {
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
    pgn: toPgn(headers, parseGame(`${Object.entries(headers).map(([k, v]) => `[${k} "${v}"]`).join('\n')}\n\n*`).root),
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
