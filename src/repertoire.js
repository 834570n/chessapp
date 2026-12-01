// Seeding bundled PGNs, chapter management, and the FEN index used by the deviation finder.
import { parsePgnFile, splitGames, parseHeaders, parseGame, fenKey, walkTree, toPgn } from './pgn.js';
import { allChapters, putChapter, chaptersBySet, getSetting, setSetting } from './db.js';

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
