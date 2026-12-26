import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { readBook, layout, notation, verdict, searchLines, scoreAt } from '../src/book.js';
import { CHAPTERS, FILE_UNDER, chapter, sansOf } from '../src/bookChapters.js';
import { fenKey } from '../src/pgn.js';

const book = readBook(JSON.parse(readFileSync('public/data/book.json', 'utf8')));
const col = (moves) => ({ sans: sansOf(moves) });

describe('verdict', () => {
  it('uses the signs chess books use, from White’s side', () => {
    const signs = [250, 120, 60, 30, 0, -30, -60, -120, -250].map((cp) => verdict(cp).sign);
    expect(signs).toEqual(['+−', '±', '⩲', '=', '=', '=', '⩱', '∓', '−+']);
    expect(verdict(60)).toMatchObject({ side: 'white', text: 'White is slightly better', score: '+0.6' });
    expect(verdict(-120)).toMatchObject({ side: 'black', text: 'Black is clearly better', score: '-1.2' });
  });
  it('knows a forced mate and an unknown score', () => {
    expect(verdict(-10000).text).toBe('Black mates');
    expect(verdict(-2).score).toBe('0.0');
    expect(verdict(null)).toBeNull();
  });
});

describe('layout', () => {
  it('puts the shared moves on top and one row per move below', () => {
    const { shared, rows } = layout([col('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5'), col('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3')]);
    expect(shared).toBe(5);
    expect(rows.map((r) => r.number)).toEqual([3, 4]);
    // White's third move is shared; Black's is where the columns part.
    expect(rows[0].cells[1]).toEqual([{ san: 'Bc4', ply: 5, same: true }, { san: 'Nf6', ply: 6, same: false }]);
    expect(rows[1].cells[0]).toEqual([null, null]);
  });
  it('still shows a row when there is only one line', () => {
    expect(layout([col('1. e4 e5 2. Nf3')]).rows.length).toBe(1);
  });
});

it('writes moves the way books do', () => {
  expect(notation(sansOf('1. e4 e5 2. Nf3'))).toBe('1.e4 e5 2.Nf3');
  expect(notation(sansOf('1. e4 e5 2. Nf3'), 1)).toBe('1…e5 2.Nf3');
});

describe('searching', () => {
  it('finds lines by name in either spelling, by code and by moves', () => {
    expect(searchLines(book.named, 'fried liver')[0].name).toMatch(/, Fried Liver Attack/);
    expect(searchLines(book.named, 'french defence').length).toBe(searchLines(book.named, 'french defense').length);
    expect(searchLines(book.named, 'C57').every((l) => l.eco === 'C57')).toBe(true);
    const byMoves = searchLines(book.named, '1.e4 e5 2.f4');
    expect(byMoves.length).toBeGreaterThan(20);
    expect(byMoves.every((l) => l.sans.slice(0, 3).join(' ') === 'e4 e5 f4')).toBe(true);
    expect(searchLines(book.named, 'zzz')).toEqual([]);
  });
});

describe('the book itself', () => {
  const play = (sans) => { const g = new Chess(); for (const s of sans) g.move(s); return g; };

  it('has a table with a name, an idea and a verdict for every line of every opening', () => {
    expect([...book.chapters.keys()]).toEqual(CHAPTERS.map((c) => c.id));
    for (const [id, { columns }] of book.chapters) {
      expect(columns.length, id).toBeGreaterThan(0);
      for (const c of columns) {
        expect(c.name && c.idea, id).toBeTruthy();
        expect(c.idea.length, c.idea).toBeLessThan(180);
        c.sans.forEach((_, i) => expect(Number.isFinite(scoreAt(book, c.sans.slice(0, i + 1)))).toBe(true));
      }
      expect(new Set(columns.map((c) => c.sans.join(' '))).size, id).toBe(columns.length);
    }
  });

  it('has only legal moves in the tables, and they reach the opening they are under', () => {
    for (const [id, { columns }] of book.chapters) {
      const targets = [chapter(id).moves, ...(chapter(id).also || [])].map((m) => fenKey(play(sansOf(m)).fen()));
      for (const c of columns) {
        const g = new Chess();
        const seen = c.sans.map((s) => { g.move(s); return fenKey(g.fen()); });
        const under = FILE_UNDER.find(([m]) => sansOf(m).every((s, i) => c.sans[i] === s))[1];
        expect(targets.some((t) => seen.includes(t)) || under === id, `${id}: ${c.sans.join(' ')}`).toBe(true);
      }
    }
  });

  it('lists every named line once, each with a score', () => {
    expect(book.named.length).toBeGreaterThan(3700);
    expect(new Set(book.named.map((l) => l.sans.join(' '))).size).toBe(book.named.length);
    expect(book.named.every((l) => Number.isFinite(l.cp))).toBe(true);
  });
});
