import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parsePgnFile, walkTree, fenKey, parseGame, mainline } from '../src/pgn.js';
import { BUNDLES, BUNDLE_VERSION, bundleEntries, textHash } from '../src/repertoire.js';
import { classifyTree, section } from '../src/openingMap.js';

const games = (path) => parsePgnFile(readFileSync(path, 'utf8'));
const V1 = ['repertoire_white', 'repertoire_black', 'plans'].flatMap((f) => games(`test/fixtures/bundle-v1/${f}.pgn`));
const V2 = ['repertoire_white', 'repertoire_black', 'plans', 'fundamentals'].flatMap((f) => games(`public/data/${f}.pgn`));

// Moves deliberately replaced since version 1, because masters play something else there
// (version 3). Every other move, note and drill position must survive.
const REPLACED = [
  // vs Jobava London: 7...Nfd7 became 7...Nc6 (masters 63%, ...Nfd7 2%).
  '1. d4 Nf6 2. Bf4 g6 3. Nc3 d5 4. e3 Bg7 5. Nf3 O-O 6. Be2 c5 7. Ne5 Nfd7 8. Nxd7 Bxd7',
  // Italian plan: 12.a4 became 12.Nbd2 (masters 88%).
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 Be7 5. O-O O-O 6. Re1 d6 7. c3 Na5 8. Bb5 a6 9. Ba4 b5 10. Bc2 c5 11. h3 Re8 12. a4 b4 13. Nbd2',
  // King's Indian, Gligoric 9.Bc1: 10...Ne7 became 10...Nd4 (engine -1.2 against -0.2; version 4).
  '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2 e5 7. Be3 Ng4 8. Bg5 f6 9. Bc1 Nc6 10. d5 Ne7',
  // vs King's Gambit: 6...Be7 became 6...Be6 (masters' first choice, engine -0.5 against 0.0; version 7).
  '1. e4 e5 2. f4 exf4 3. Nf3 d5 4. exd5 Nf6 5. Bc4 Nxd5 6. O-O Be7',
];
// Moves dropped in version 12, after every move of yours was checked again: [moves kept, what followed].
const DROPPED = [
  // French: the Milner-Barry Gambit gives White a worse game (engine -0.7); 6.a3 stays.
  ['1. e4 e6 2. d4 d5 3. e5 c5 4. c3 Nc6 5. Nf3 Qb6', '6. Bd3 cxd4 7. cxd4 Bd7 8. O-O Nxd4 9. Nxd4 Qxd4 10. Nc3 a6 11. Qe2 Ne7 12. Kh1 Ng6 13. f4'],
  ['1. e4 e6 2. d4 d5 3. e5 c5 4. c3 Nc6 5. Nf3 Qb6', '6. Bd3 cxd4 7. cxd4 Bd7 8. O-O Nxd4 9. Nxd4 Qxd4 10. Nc3 Qxe5 11. Re1 Qb8 12. Nxd5 Bd6 13. Qg4'],
  ['1. e4 e6 2. d4 d5 3. e5 c5 4. c3 Nc6 5. Nf3 Qb6', '6. Bd3 cxd4 7. cxd4 Nxd4 8. Nxd4 Qxd4 9. Bb5+'],
  ['1. e4 e6 2. d4 d5 3. e5 c5 4. c3 Nc6 5. Nf3 Qb6', '6. Bd3 Bd7 7. dxc5 Bxc5 8. O-O'],
  // Scandinavian: masters castle and play h3 here; Ruy Lopez: 10...Bg4 (engine 0.0 against -0.6);
  // Colle: 6...Nbd7 (0.0 against -0.6).
  ['1. e4 d5 2. exd5 Qxd5 3. Nc3 Qd6 4. d4 Nf6 5. Nf3 a6 6. g3 Bg4 7. Bg2 Nc6', '8. h3 Bh5 9. O-O'],
  ['1. e4 d5 2. exd5 Nf6 3. d4 Nxd5 4. Nf3 g6 5. c4 Nb6 6. Nc3 Bg7 7. Be3 O-O', '8. Be2'],
  ['1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 dxc6 5. O-O f6 6. d4 exd4 7. Nxd4 c5 8. Nb3 Qxd1 9. Rxd1', '9... Bd6'],
  ['1. d4 Nf6 2. Nf3 g6 3. e3 Bg7 4. b3 O-O 5. Bb2 d6 6. Be2', '6... e5'],
];
const REPLACED_NOTES = [/^PLAN: The slow Italian\. Keep the light-squared bishop, fight on the queenside/, /^Hit Black's queenside pawns/, /^Next: Nf1-g3 and a d4 break/,
  // Notes that named chapters by their old codes, or sent you to a reference book (version 4).
  /\b[WBP]\d+b?\b|\bMCO\b/,
  // Notes replaced by a plain reason for the same move (version 5).
  /^The point of the Scandinavian for White/, /^Classical Scotch: easy/, /^Tempo on the queen/, /^White skipped h3/, /^The key move\. It stops e4/, /^Prevents e4 and kills/, /^\.\.\.c5: same break as against the London\. Your game/, /^Move orders that reach/,
  // Wrong: ...d6 opens the c8 bishop's diagonal (version 6).
  /^Black's \.\.\.d6 shut his own c8 bishop/,
  // Wrong or overstated (version 7).
  // About moves dropped or replaced in version 12.
  /^TRAP: 7\.\.\.Nxd4\?\?/, /^Offer d4\. If Black declines/, /^A pawn down for a big development lead/, /^Kh1 avoids queen checks/, /^Too greedy\.$/, /^A huge attack: Qxg7/, /^Discovered attack on the queen\. White wins it/, /^Taking on c5 gains time on the queen/, /^A Grunfeld-style center/, /^The bishop pair makes up for the damaged pawns/, /^If dxe5, then \.\.\.Ng4/,
  /^Prepares to castle at once/, /^Covers f8: Black can never castle kingside/, /The g5 pawn looks loose but is safe while White has no queen/];
const replacedMoves = new Set();
const replacedPositions = new Set();
for (const line of REPLACED) {
  const nodes = mainline(parseGame(line).root);
  // Only the moves after the point where the line was changed.
  const from = line.includes('Nfd7') ? 13 : line.includes('10. d5 Ne7') ? 19 : line.includes('2. f4') ? 11 : 22;
  for (const n of nodes.slice(from + 1)) { replacedMoves.add(`${fenKey(n.parent.fen)}|${n.uci}`); replacedPositions.add(fenKey(n.fen)); }
}
for (const [kept, dropped] of DROPPED) {
  const nodes = mainline(parseGame(`${kept} ${dropped} *`).root);
  for (const n of nodes.slice(mainline(parseGame(`${kept} *`).root).length)) { replacedMoves.add(`${fenKey(n.parent.fen)}|${n.uci}`); replacedPositions.add(fenKey(n.parent.fen)); replacedPositions.add(fenKey(n.fen)); }
}

function facts(list) {
  const moves = new Set();
  const notes = new Set();
  const noteAt = new Map(); // note -> the positions it is written on
  const longest = new Map(); // position -> length of the longest note on it
  for (const g of list) {
    walkTree(g.root, (n) => {
      const text = (n.comment || '').replace(/\s+/g, ' ').trim();
      if (text) { noteAt.set(text, [...(noteAt.get(text) || []), fenKey(n.fen)]); longest.set(fenKey(n.fen), Math.max(longest.get(fenKey(n.fen)) || 0, text.length)); }
      if (n.parent) moves.add(`${fenKey(n.parent.fen)}|${n.uci}`);
      if (n.comment && !/^(White|Black) repertoire:/.test(n.comment)) notes.add(n.comment.replace(/\s+/g, ' ').trim());
    });
  }
  return { moves, notes, noteAt, longest };
}

describe('version 2 bundle', () => {
  it('parses without errors', () => {
    for (const g of V2) expect(g.errors, g.headers.Event).toEqual([]);
  });

  it('keeps every move and every note of version 1', () => {
    const before = facts(V1);
    const after = facts(V2);
    // Chapter introductions moved from the first moves to the start of the chapter, joined together.
    // Since version 13 a short note may have made way for a fuller one on the same position.
    const fuller = (c) => (before.noteAt.get(c) || []).every((k) => (after.longest.get(k) || 0) > c.length);
    const kept = (c) => after.notes.has(c) || [...after.notes].some((n) => n.includes(c)) || fuller(c);
    expect([...before.moves].filter((m) => !after.moves.has(m) && !replacedMoves.has(m))).toEqual([]);
    expect([...before.notes].filter((c) => !kept(c) && !REPLACED_NOTES.some((r) => r.test(c)))).toEqual([]);
  });

  it('keeps every drill position of version 1 (so review progress carries over)', () => {
    // Drill cards are keyed by position: positions where the repertoire side is to move.
    const drillKeys = (list, orient) => {
      const keys = new Set();
      for (const g of list.filter((x) => x.headers.Orientation === orient)) {
        walkTree(g.root, (n) => { if (n.children.length && n.fen.split(' ')[1] === orient[0]) keys.add(fenKey(n.fen)); });
      }
      return keys;
    };
    for (const orient of ['white', 'black']) {
      const v2 = drillKeys(V2, orient);
      expect([...drillKeys(V1, orient)].filter((k) => !v2.has(k) && !replacedPositions.has(k))).toEqual([]);
    }
  });

  it('places every chapter on the opening map', () => {
    const unplaced = V2.filter((g) => !(g.headers.Section ? section(g.headers.Section) : classifyTree(g.root))).map((g) => g.headers.Event);
    expect(unplaced).toEqual([]);
  });

  it.each([
    ['Evans Gambit', 'evans'],
    ['Two Knights: 4.d3', 'twoknights'],
    ['Petrov: 3.Nxe5', 'petrov'],
    ['vs Italian: 3...Bc5 (and the Evans)', 'giuoco'],
    ['vs Scotch', 'scotch'],
    ["vs King's Gambit", 'kingsgambit'],
    ['KID: Classical, 8.d5 (Mar del Plata, Bayonet)', 'kid-classical'],
    ['KID: Sämisch (5.f3)', 'kid-samisch'],
    ['KID: Fianchetto (g3)', 'kid-fianchetto'],
    ['vs Trompowsky (2.Bg5)', 'trompowsky'],
    ['Evans plan: Ba3 and the uncastled king', 'evans'],
    ['Model game: The Evergreen Game (Evans Gambit)', 'evans'],
    ['KID plan: the Mar del Plata attack (...f5, ...f4, ...g5)', 'kid-classical'],
    ['Sicilian: Najdorf', 'najdorf'],
    ['Grünfeld Defence', 'grunfeld'],
  ])('%s → %s', (name, id) => {
    const g = V2.find((x) => x.headers.Event === name);
    expect(g, name).toBeTruthy();
    expect(g.headers.Section || classifyTree(g.root).id).toBe(id);
  });
});

describe('version 4 bundle', () => {
  const all = ['repertoire_white', 'repertoire_black', 'plans', 'fundamentals', 'gm_starter', 'gm_kid'].flatMap((f) => games(`public/data/${f}.pgn`));

  it('names chapters in its notes instead of the old codes', () => {
    const coded = all.flatMap((g) => {
      const found = [];
      walkTree(g.root, (n) => { for (const c of [n.comment, n.preComment]) if (/\b[WBP]\d+b?\b|\bMCO\b/.test(c || '')) found.push(`${g.headers.Event}: ${c}`); });
      return found;
    });
    expect(coded).toEqual([]);
  });

  it('answers the quiet first moves and the weak second moves', () => {
    const answer = (orient, moves) => {
      const key = fenKey(mainline(parseGame(moves).root).at(-1).fen);
      const found = new Set();
      for (const g of all.filter((x) => x.headers.Orientation === orient)) walkTree(g.root, (n) => { if (fenKey(n.fen) === key && n.children.length) found.add(n.children[0].san); });
      return [...found];
    };
    expect(answer('black', '1. f4 *')).toEqual(['d5']);
    for (const m of ['1. b3 *', '1. g3 *', '1. b4 *', '1. Nc3 *']) expect(answer('black', m), m).toEqual(['e5']);
    expect(answer('white', '1. e4 e5 2. Nf3 f6 *')).toEqual(['Nxe5']);
    // Slow moves after 1.e4 e5 (version 6): Black always has an answer.
    for (const m of ['2. d3', '2. h3', '2. a3', '2. c3', '2. Nf3 Nc6 3. d3', '2. Nf3 Nc6 3. h3']) expect(answer('black', `1. e4 e5 ${m} *`), m).toEqual(['Nf6']);
    for (const m of ['1. d3', '1. e3', '1. h4']) expect(answer('black', `${m} *`), m).toEqual(['e5']);
    expect(answer('white', '1. e4 b6 *')).toEqual(['d4']);
    expect(answer('white', '1. e4 Nc6 *')).toEqual(['Nf3']);
  });

  it('makes 6.a3 the first choice against the French', () => {
    const french = V2.find((g) => g.headers.Event === 'French: Advance 3.e5');
    expect(mainline(french.root).map((n) => n.san)[11]).toBe('a3');
  });
});

describe('bundle fingerprints', () => {
  it('public/data/bundle.json matches the bundled files (run node scripts/bundle-manifest.mjs)', () => {
    const manifest = JSON.parse(readFileSync('public/data/bundle.json', 'utf8'));
    expect(manifest.version).toBe(BUNDLE_VERSION);
    const now = {};
    for (const b of BUNDLES) for (const e of bundleEntries(readFileSync(`public/${b.file}`, 'utf8'), b.set)) now[e.id] = textHash(e.pgn);
    expect(manifest.chapters).toEqual(now);
  });

  it('keeps the fingerprints of every earlier version', () => {
    for (let v = 1; v < BUNDLE_VERSION; v++) expect(Object.keys(JSON.parse(readFileSync(`public/data/bundle-v${v}.json`, 'utf8'))).length).toBeGreaterThan(0);
  });

  it('gives every King\'s Indian master game an opening name and a place on the map', () => {
    const kid = games('public/data/gm_kid.pgn');
    expect(kid.length).toBeGreaterThanOrEqual(15);
    for (const g of kid) {
      expect(g.errors).toEqual([]);
      expect(g.headers.Opening).toMatch(/King's Indian/);
      expect(classifyTree(g.root).id).toMatch(/^kid/);
    }
  });
});
