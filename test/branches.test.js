import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { branchesAt, lineIndex, readBranches, shortName, trail, usualMoves } from '../src/branches.js';
import { positionId } from '../src/lineFormat.js';

const json = (name) => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8'));
const data = json('branches');
const map = readBranches(data);
const tree = json('book-tree');
const fensOf = (moves) => { const g = new Chess(); return [g.fen(), ...moves.split(' ').filter(Boolean).map((s) => { g.move(s); return g.fen(); })]; };
const at = (moves, opts) => branchesAt(map, tree, fensOf(moves).at(-1), opts);
const branch = (moves, san) => at(moves).branches.find((b) => b.san === san);

describe('the map of openings', () => {
  it('leads from the start to every position by legal moves', () => {
    const fen = [];
    const reach = (i) => {
      const path = [];
      for (let n = i; fen[n] === undefined && map.from[n] >= 0; n = map.from[n]) { path.push(n); if (path.length > 60) throw new Error(`going round in circles at ${i}`); }
      if (map.from[i] < 0) fen[i] ??= new Chess().fen();
      for (const n of path.reverse()) { const g = new Chess(fen[map.from[n]] ?? new Chess().fen()); g.move(map.sans[n]); fen[n] = g.fen(); }
    };
    map.from.forEach((_, i) => { reach(i); expect(positionId(fen[i])).toBe(data.ids.slice(8 * i, 8 * i + 8)); });
    expect(map.from.filter((f) => f < 0).length).toBe(1);
    for (const [from, san, to] of data.others) { const g = new Chess(fen[from]); g.move(san); expect(positionId(g.fen())).toBe(data.ids.slice(8 * to, 8 * to + 8)); }
  }, 60000);

  it('is up to date with the names, the tables and the lessons', () => {
    const missing = (lines) => lines.filter((moves) => !map.index.has(positionId(fensOf(moves).at(-1))));
    const book = Object.values(json('book'));
    expect(missing(book.flatMap((c) => c.columns.map(([m]) => m)))).toEqual([]);
    expect(missing(json('course').lines.map((l) => l.moves.replace(/\?/g, '')))).toEqual([]);
  }, 60000);
});

describe('the branches of a position', () => {
  it('name the opening each move leads to, most played first', () => {
    const r = at('e4 e5 Nf3 Nc6');
    expect(r.branches.slice(0, 3).map((b) => [b.san, b.title])).toEqual([['Bb5', 'Ruy Lopez'], ['Bc4', 'Italian Game'], ['d4', 'Scotch Game']]);
    expect(branch('e4 e5 Nf3 Nc6 Bc4', 'Bc5').next.map((n) => n.title)).toContain('Evans Gambit');
    expect(branch('e4 e5 Nf3 Nc6 Bc4', 'Nd4').weak).toBe(true);
    expect(branch('', 'e4').joins).toBe('');
  });

  it('say where a move transposes, now or a few moves later', () => {
    expect(branch('e4 e5 Bc4 Nc6', 'Nf3').joins).toBe('Italian Game');
    expect(branch('c4 Nf6 Nc3 g6', 'd4').joins).toMatch(/^King's Indian/);
    expect(branch('d4 e6', 'e4').joins).toBe('French Defense');
    expect(branch('e4 e5 Nf3 Nc6 Bc4 Nf6', 'Nc3').joins).toBe('Four Knights Game: Italian Variation');
    for (const [moves, san] of [['', 'e4'], ['e4', 'c5'], ['e4 e5 Nf3 Nc6', 'Bb5'], ['e4 e5 Nf3 Nc6 Nc3', 'Nf6'], ['d4 Nf6 c4 g6 Nc3', 'Bg7'], ['e4 e5', 'f4']]) expect(branch(moves, san).joins, `${moves} ${san}`).toBe('');
    expect(branch('e4 e5 Nf3 Nc6', 'Bc4').joins).toBe('');
    expect(branch('e4 e5', 'Nc3').joins).toBe(''); // the Vienna's own road
    expect(at('e4 e5 Bc4').branches.find((b) => b.san === 'Nc6').next.find((n) => n.san === 'Nf3').joins).toBe('Italian Game');
    for (const start of ['', 'e4 e5', 'e4 e5 Bc4', 'd4 Nf6', 'e4 e5 Nf3 Nc6 Bc4 Nf6']) {
      for (const c of at(start).crossings) { const fen = fensOf([start, ...c.sans].join(' ').trim()).at(-1); expect(map.index.has(positionId(fen))).toBe(true); expect(c.name).toBeTruthy(); }
    }
    expect(at('e4 e5 Nf3 Nc6 Bc4 Nf6').crossings).toContainEqual({ sans: ['d4', 'exd4'], name: 'Scotch Game: Scotch Gambit' });
  });

  it('list the other ways in', () => {
    expect(at('e4 e5 Nf3 Nc6 Bc4').roads).toContainEqual(['e4', 'e5', 'Bc4', 'Nc6', 'Nf3']);
    expect(usualMoves(map, map.index.get(positionId(fensOf('e4 e5 Bc4 Nc6 Nf3').at(-1))))).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']);
  });

  it('are empty where no opening goes, and find the way back when there is one', () => {
    expect(at('e4 h5 a3')).toMatchObject({ known: false, branches: [], crossings: [], roads: [] });
    const game = new Chess('8/8/8/8/8/8/8/K1k5 w - - 0 1');
    expect(branchesAt(map, tree, game.fen()).branches).toEqual([]);
    expect(at('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O').known).toBe(true);
  });

  it('mark the moves you play and the ones you have an answer to', () => {
    const fens = fensOf('e4 e5 Nf3');
    const line = (id, side, own) => ({ id, side, own: own.map(([fen, uci]) => ({ key: positionId(fen) + uci })) });
    const lines = lineIndex(new Map([['a', [line('w1', 'white', [[fens[0], 'e2e4'], [fens[2], 'g1f3']]), line('b1', 'black', [[fens[1], 'e7e5']])]]]), (l) => l.id === 'w1');
    expect(at('', { lines }).branches.find((b) => b.san === 'e4').yours).toEqual({ own: { total: 1, learned: 1 }, ready: { total: 1, learned: 0 } });
    expect(at('', { lines }).branches.find((b) => b.san === 'd4').yours).toBeNull();
    expect(at('e4', { lines }).branches.find((b) => b.san === 'e5').yours).toEqual({ own: { total: 1, learned: 0 }, ready: { total: 1, learned: 1 } });
    expect(at('', { lines }).branches.find((b) => b.san === 'e4').next[0]).toMatchObject({ san: 'e5', yours: true });
  });
});

it('shortens a name to what is new in it', () => {
  expect(shortName('Italian Game: Two Knights Defense, Fritz Variation', 'Italian Game: Two Knights Defense')).toBe('Fritz Variation');
  expect(shortName('Italian Game: Evans Gambit, Main Line', 'Italian Game: Evans Gambit Accepted')).toBe('Main Line');
  expect(shortName('Italian Game', 'King\'s Pawn Game')).toBe('Italian Game');
  expect(shortName('Italian Game', 'Italian Game')).toBe('');
});

it('tells the way here, with the places where it crossed over', () => {
  expect(trail(map, fensOf('e4 e5 Bc4 Nc6 Nf3')).map((s) => [s.name, s.joins])).toEqual([['King\'s Pawn Game', false], ['Bishop\'s Opening', false], ['Italian Game', true]]);
  expect(trail(map, fensOf('')).length).toBe(0);
});
