import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { gamesFor, readBook } from '../src/book.js';
import { hash, movesAt } from '../src/bookTree.js';

const json = (name) => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8'));
const book = readBook(json('book'));
const tree = json('book-tree');
const games = json('book-games');
const fensOf = (sans) => { const g = new Chess(); return [g.fen(), ...sans.map((s) => { g.move(s); return g.fen(); })]; };

describe('the moves masters play', () => {
  it('names a position the same way whatever the move counters say', () => {
    expect(hash('8/8/8/8/8/8/8/K1k5 w - - 0 1')).toBe(hash('8/8/8/8/8/8/8/K1k5 w - - 12 40'));
    expect(movesAt(tree, '8/8/8/8/8/8/8/K1k5 w - - 0 1')).toBeNull();
    expect(movesAt(undefined, new Chess().fen())).toBeNull();
  });

  it('gives shares of all games, and the results', () => {
    const at = movesAt({ [hash(new Chess().fen())]: [50, 30, 20, 'e4', 60, 35, 'd4', 40, 30] }, new Chess().fen());
    expect(at).toEqual({ total: 100, white: 50, draws: 30, black: 20, moves: [{ san: 'e4', games: 60, share: 60, cp: 35 }, { san: 'd4', games: 40, share: 40, cp: 30 }] });
  });

  it('covers the start of every table, with legal moves and a score for each', () => {
    for (const [id, { columns }] of book.chapters) {
      for (const c of columns) {
        fensOf(c.sans).slice(0, 5).forEach((fen, i) => {
          const at = movesAt(tree, fen);
          if (!at) return; // nobody plays this at master level
          const legal = new Chess(fen).moves();
          for (const m of at.moves) {
            expect(legal, `${id}: ${c.sans.slice(0, i).join(' ')}`).toContain(m.san);
            expect(Number.isFinite(m.cp)).toBe(true);
          }
        });
      }
    }
    expect(movesAt(tree, new Chess().fen()).total).toBeGreaterThan(1e6);
  });
});

const place = (fen) => fen.split(' ').slice(0, 3).join(' ');
describe('the games', () => {
  it('follow the line they stand under as far as they say, and are legal to the end', () => {
    let n = 0;
    for (const [id, { columns }] of book.chapters) {
      const lists = gamesFor(games, id);
      expect(lists.length, id).toBe(columns.length);
      lists.forEach((list, i) => {
        const line = fensOf(columns[i].sans).map(place);
        for (const g of list) {
          n++;
          const fens = fensOf(g.sans);
          // It may have come there by another road, so only the position counts.
          expect(line, `${g.white} – ${g.black} under ${id} ${i + 1}`).toContain(place(fens[g.until]));
          expect(g.white && g.black && g.year > 1800 && /^(1-0|0-1|1\/2-1\/2)$/.test(g.result)).toBe(true);
        }
      });
    }
    expect(n).toBeGreaterThan(600);
  });
});

it('has key positions that show what they say, in the main openings', () => {
  const keys = [...book.chapters.values()].flatMap((c) => c.keys);
  expect(keys.length).toBeGreaterThan(45);
  for (const k of keys) {
    fensOf(k.sans);
    expect(k.idea.length, k.idea).toBeLessThan(151);
    for (const s of k.shapes) expect(s.brush && /^[a-h][1-8]$/.test(s.orig) && (!s.dest || /^[a-h][1-8]$/.test(s.dest)), k.name).toBeTruthy();
  }
});
