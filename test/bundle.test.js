import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parsePgnFile, walkTree, fenKey } from '../src/pgn.js';
import { classifyTree, section } from '../src/openingMap.js';

const games = (path) => parsePgnFile(readFileSync(path, 'utf8'));
const V1 = ['repertoire_white', 'repertoire_black', 'plans'].flatMap((f) => games(`test/fixtures/bundle-v1/${f}.pgn`));
const V2 = ['repertoire_white', 'repertoire_black', 'plans', 'fundamentals'].flatMap((f) => games(`public/data/${f}.pgn`));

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
    expect([...before.moves].filter((m) => !after.moves.has(m))).toEqual([]);
    expect([...before.notes].filter((c) => !after.notes.has(c))).toEqual([]);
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
      expect([...drillKeys(V1, orient)].filter((k) => !v2.has(k))).toEqual([]);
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
