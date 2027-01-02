import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { annotated, buildMap, isBelow, shownMoves } from '../src/lineTree.js';
import { readBranches } from '../src/branches.js';

const json = (name) => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8'));
const openings = readBranches(json('branches'));
const line = (moves, extra = {}) => ({ id: moves, name: `line ${moves}`, side: 'white', sans: moves.split(' '), own: [{ card: null }], ...extra });
const seen = { own: [{ card: { seen: true } }] };
const names = (stops) => stops.map((s) => s.sans.slice(s.from).join(' '));

const LINES = [
  line('e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3', seen), line('e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bb6 a4'), line('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5'),
  line('e4 c5 Nf3'), line('d4 d5', { side: 'black' }),
];
const small = buildMap(LINES, 'white', openings);

describe('the map of your lines', () => {
  it('has a stop wherever they part, biggest branch first', () => {
    expect(names(small.stops)).toEqual(['e4', 'e5 Nf3 Nc6 Bc4', 'Bc5 b4', 'Bxb4 c3', 'Bb6 a4', 'Nf6 Ng5', 'c5 Nf3']);
    expect(small.root.kids.map((k) => k.lines.length)).toEqual([3, 1]);
    expect(small.stops.map((s) => s.learned)).toEqual([1, 1, 1, 1, 0, 0, 0]);
  });
  it('names each by the opening it gets to, and the ends by their line', () => {
    expect(small.stops[1].name).toBe('Italian Game');
    expect(small.stops[2].name).toMatch(/Evans/);
    expect(small.stops[3].name).toBe(LINES[0].name);
  });
  it('keeps a line that ends on the way to another', () => {
    const m = buildMap([line('e4 e5'), line('e4 e5 Nf3 Nc6')], 'white');
    expect(names(m.stops)).toEqual(['e4 e5', 'Nf3 Nc6']);
    expect(m.root.line.sans).toEqual(['e4', 'e5']);
  });
  it('is only the start without lines', () => {
    const m = buildMap([], 'black', openings);
    expect(m.stops.length).toBe(1);
  });
  it('joins two roads to one position, once', () => {
    const m = buildMap([line('e4 e5 Nf3 Nc6 Bc4 Nf6'), line('e4 e5 Bc4 Nc6 Nf3 Nf6 d3')], 'white');
    const [a, b] = m.root.kids;
    expect(a.same).toEqual([b]);
    expect(b.same).toEqual([a]);
  });
  it('shows a choice and the answer to it', () => {
    expect(small.stops.map((s) => shownMoves(s, 'white'))).toEqual([1, 2, 2, 2, 2, 2, 2]);
    expect(shownMoves({ parent: {}, from: 2, sans: ['e4', 'e5', 'Nf3', 'Nc6'] }, 'white')).toBe(1);
  });
  it('has the marks and notes of the lessons with the moves', () => {
    const m = buildMap([line('e4 e5 Qh5', { marks: ['', '', '?'], notes: [['Centre.', ''], null, null] }), line('e4 e5 Qh5 Nc6', { marks: ['', '', '?', ''], notes: [null, ['Same.', ''], null, null] })], 'white');
    expect(annotated(m.root)).toEqual([{ at: 0, san: 'e4', note: 'Centre.' }, { at: 1, san: 'e5', note: 'Same.' }, { at: 2, san: 'Qh5?', note: '' }]);
    expect(annotated(m.root.kids[0])).toEqual([{ at: 3, san: 'Nc6', note: '' }]);
  });
});

describe('the whole course', () => {
  const course = json('course').lines.map((l) => ({ ...l, sans: l.moves.replace(/\?/g, '').split(' '), own: [{ card: null }], side: l.keys.length && l.unit.match(/^(italian|sicilian|french|carokann|scandinavian|whiteopen|whiteother)$/) ? 'white' : 'black' }));
  for (const side of ['white', 'black']) {
    it(`is on ${side}'s map, with a name and a question for every stop that hides something`, () => {
      const m = buildMap(course, side, openings);
      const lines = course.filter((l) => l.side === side);
      expect(m.root.lines.length).toBe(lines.length);
      for (const s of m.stops) {
        const g = new Chess();
        for (const san of s.sans) g.move(san);
        expect(g.fen()).toBe(s.fen);
        if (s.kids.length) expect(s.kids.reduce((n, k) => n + k.lines.length, s.line ? 1 : 0)).toBeGreaterThanOrEqual(s.lines.length - 1);
        else expect(s.name).toBeTruthy();
      }
      expect(m.stops.some((s) => s.same.length)).toBe(true);
    }, 60000);
  }
});
