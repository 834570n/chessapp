import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { annotated, answered, buildMap, isBelow, mergeRecall, pickQuestions, questions, shownMoves } from '../src/lineTree.js';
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
    expect(small.root.asks).toBe(false);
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
    expect(questions(m)).toEqual([]);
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
      const qs = questions(m);
      expect(new Set(qs.map((q) => q.key)).size).toBe(qs.length);
      expect(qs.length).toBeGreaterThan(80);
    }, 60000);
  }
});

describe('from memory', () => {
  const all = questions(small);
  it('asks for the moves you are not shown and for the ways on', () => {
    expect(all.map((q) => [q.kind, q.stop.id])).toEqual([['fork', 0], ['road', 1], ['fork', 1], ['fork', 2]]);
    expect(questions(small, { ids: new Set([LINES[1].id]), from: 4 }).map((q) => q.stop.id)).toEqual([1, 1, 2]);
    expect(isBelow(small.stops[3], small.stops[1])).toBe(true);
  });
  it('asks what is due, then what is new from the start on, in the order of the map', () => {
    let record = {};
    expect(pickQuestions(all, record, { count: 2 })).toEqual([all[0], all[1]]);
    record = answered(record, all[0], true, 0);
    record = answered(record, all[3], false, 0);
    expect(pickQuestions(all, record, { now: 1000, count: 2 })).toEqual([all[1], all[3]]);
    expect(pickQuestions(all, record, { now: 2 * 864e5, count: 2 })).toEqual([all[0], all[3]]);
    expect(pickQuestions(all, record, { now: 1000, count: 1 })).toEqual([all[3]]);
    record = answered({}, { ...all[0], size: 1 }, true, 0); // another line has come in since
    expect(pickQuestions(all, record, { now: 1000, count: 1 })).toEqual([all[0]]);
  });
  it('waits longer each time you know it, and starts again when you do not', () => {
    let r = {};
    const q = { key: 'k', size: 2 };
    const waits = [];
    for (let i = 0; i < 8; i++) { r = answered(r, q, true, 0); waits.push(r.k.due / 864e5); }
    expect(waits).toEqual([1, 3, 7, 16, 35, 90, 90, 90]);
    r = answered(r, q, false, 5);
    expect(r.k).toEqual({ run: 0, size: 2, at: 5, due: 5 });
  });
  it('keeps the later answer of two devices', () => {
    expect(mergeRecall({ a: { at: 2 }, b: { at: 1 } }, { a: { at: 1 }, b: { at: 3 }, c: { at: 1 } })).toEqual({ a: { at: 2 }, b: { at: 3 }, c: { at: 1 } });
  });
});
