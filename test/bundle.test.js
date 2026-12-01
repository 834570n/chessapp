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
];
const REPLACED_NOTES = [/^PLAN: The slow Italian\. Keep the light-squared bishop, fight on the queenside/, /^Hit Black's queenside pawns/, /^Next: Nf1-g3 and a d4 break/];
const replacedMoves = new Set();
const replacedPositions = new Set();
for (const line of REPLACED) {
  const nodes = mainline(parseGame(line).root);
  // Only the moves after the point where the line was changed.
  const from = line.includes('Nfd7') ? 13 : 22;
  for (const n of nodes.slice(from + 1)) { replacedMoves.add(`${fenKey(n.parent.fen)}|${n.uci}`); replacedPositions.add(fenKey(n.fen)); }
}

function facts(list) {
  const moves = new Set();
  const notes = new Set();
  for (const g of list) {
    walkTree(g.root, (n) => {
      if (n.parent) moves.add(`${fenKey(n.parent.fen)}|${n.uci}`);
      if (n.comment && !/^(White|Black) repertoire:/.test(n.comment)) notes.add(n.comment);
    });
  }
  return { moves, notes };
}

describe('version 2 bundle', () => {
  it('parses without errors', () => {
    for (const g of V2) expect(g.errors, g.headers.Event).toEqual([]);
  });

  it('keeps every move and every note of version 1', () => {
    const before = facts(V1);
    const after = facts(V2);
    expect([...before.moves].filter((m) => !after.moves.has(m) && !replacedMoves.has(m))).toEqual([]);
    expect([...before.notes].filter((c) => !after.notes.has(c) && !REPLACED_NOTES.some((r) => r.test(c.replace(/\s+/g, ' '))))).toEqual([]);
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
