// What you have in each section of the Opening Map: repertoire chapters, plans, model games,
// fundamentals, library games, your own games and drill cards. Built from the database on
// demand; classification is cached on each chapter and game record.
import { parseGame } from './pgn.js';
import { SECTIONS, section, classifyTree, sectionsOnLine } from './openingMap.js';
import { textHash } from './repertoire.js';
import { allChapters, allGames, allSrs, putChapter, putGame } from './db.js';

// Bump when the map's sections or their positions change, so saved classifications are redone.
export const MAP_VERSION = 5;

// What a saved classification was made from.
const sectionStamp = (ch) => `${MAP_VERSION}:${textHash(ch.pgn)}`;

const HEADER_SECTION = /^\s*\[Section\s+"([^"]+)"\]/m;

export function chapterSection(ch) {
  const forced = HEADER_SECTION.exec(ch.pgn);
  if (forced && section(forced[1])) return forced[1];
  const s = classifyTree(parseGame(ch.pgn).root);
  return s ? s.id : null;
}

export function gameSection(game) {
  const line = sectionsOnLine(parseGame(game.pgn.replace(/\{[^}]*\}/g, '')).root);
  return line.length ? line.at(-1).id : null;
}

const empty = () => ({ white: [], black: [], plans: [], models: [], fundamentals: [], library: [], myGames: [], cards: { total: 0, learned: 0, due: 0 } });

// Pure: chapters, games and drill cards in, index out.
export function buildSectionIndex({ chapters, games = [], cards = [], now = Date.now() }) {
  const own = new Map(SECTIONS.map((s) => [s.id, empty()]));
  const unplaced = [];
  const chapterSectionOf = new Map();
  for (const ch of chapters) {
    const id = ch.section !== undefined && ch.sectionHash === sectionStamp(ch) ? ch.section : chapterSection(ch);
    chapterSectionOf.set(ch.id, id);
    if (!id) { unplaced.push(ch); continue; }
    const e = own.get(id);
    if (ch.set === 'library') e.library.push(ch);
    else if (ch.kind === 'game') e.models.push(ch);
    else if (ch.set === 'plans') e.plans.push(ch);
    else if (ch.set === 'fundamentals') e.fundamentals.push(ch);
    else if (ch.orientation === 'black') e.black.push(ch);
    else e.white.push(ch);
  }
  for (const g of games) {
    const id = g.section !== undefined ? g.section : gameSection(g);
    if (id) own.get(id).myGames.push(g);
  }
  for (const c of cards) {
    // A card shared by chapters in several sections counts once per section.
    const ids = new Set((c.chapterIds || [c.chapterId]).map((x) => chapterSectionOf.get(x)).filter(Boolean));
    for (const id of ids) {
      const k = own.get(id).cards;
      k.total++;
      if (c.seen) k.learned++;
      if (c.seen && c.due <= now) k.due++;
    }
  }
  const memo = new Map();
  const total = (id) => {
    if (memo.has(id)) return memo.get(id);
    const e = own.get(id);
    const t = {
      white: e.white.length, black: e.black.length, plans: e.plans.length, models: e.models.length,
      fundamentals: e.fundamentals.length, library: e.library.length, myGames: e.myGames.length,
      cards: e.cards.total, learned: e.cards.learned, due: e.cards.due,
    };
    for (const child of SECTIONS.filter((s) => s.parent === id)) {
      const c = total(child.id);
      for (const k of Object.keys(t)) t[k] += c[k];
    }
    memo.set(id, t);
    return t;
  };
  return { own, total, unplaced, chapterSectionOf };
}

// Repertoire chapter ids (white and black) of a section and everything below it.
export function sectionChapterIds(idx, id) {
  const e = idx.own.get(id);
  const ids = [...e.white, ...e.black].map((c) => c.id);
  for (const child of SECTIONS.filter((s) => s.parent === id)) ids.push(...sectionChapterIds(idx, child.id));
  return ids;
}

// From the database. Classifications are saved back so later loads skip the parsing.
export async function loadSectionIndex() {
  const chapters = await allChapters();
  const games = (await allGames()).filter((g) => g.source !== 'practice'); // real games only
  for (const ch of chapters) {
    const hash = sectionStamp(ch);
    if (ch.section === undefined || ch.sectionHash !== hash) {
      ch.section = chapterSection(ch);
      ch.sectionHash = hash;
      await putChapter(ch);
    }
  }
  for (const g of games) {
    if (g.section === undefined || g.sectionMap !== MAP_VERSION) { g.section = gameSection(g); g.sectionMap = MAP_VERSION; await putGame(g); }
  }
  return buildSectionIndex({ chapters, games, cards: await allSrs() });
}
