import { describe, it, expect } from 'vitest';
import { buildSectionIndex, chapterSection, sectionChapterIds } from '../src/sectionIndex.js';

const ch = (id, set, pgn, extra = {}) => ({ id, set, name: id, kind: set === 'plans' ? 'plan' : set === 'library' ? 'game' : set === 'fundamentals' ? 'fundamental' : 'repertoire', orientation: set === 'black' ? 'black' : 'white', pgn, ...extra });

const EVANS = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4 Bxb4 5. c3 *';
const KID = '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. f3 O-O *';

describe('chapterSection', () => {
  it('classifies a chapter by its moves', () => {
    expect(chapterSection(ch('a', 'white', EVANS))).toBe('evans');
  });

  it('honours a Section header', () => {
    expect(chapterSection(ch('a', 'black', '[Section "jobava"]\n\n1. d4 Nf6 2. Bf4 *'))).toBe('jobava');
  });

  it('ignores an unknown Section header', () => {
    expect(chapterSection(ch('a', 'white', `[Section "nope"]\n\n${EVANS}`))).toBe('evans');
  });
});

describe('buildSectionIndex', () => {
  const chapters = [
    ch('w1', 'white', EVANS),
    ch('p1', 'plans', EVANS),
    ch('g1', 'plans', EVANS, { kind: 'game' }),
    ch('b1', 'black', KID),
    ch('f1', 'fundamentals', '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 *'),
    ch('l1', 'library', `[Result "1-0"]\n\n${EVANS}`),
    ch('x', 'white', '1. a3 *'),
  ];
  const games = [{ id: 'm1', pgn: '1. d4 {[%clk 0:05:00]} Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. f3 O-O 1-0' }];
  const now = 1000;
  const cards = [
    { chapterIds: ['w1'], seen: true, due: 10 },
    { chapterIds: ['w1'], seen: true, due: 5000 },
    { chapterIds: ['b1'], seen: false, due: 0 },
  ];
  const idx = buildSectionIndex({ chapters, games, cards, now });

  it('files every kind of content under its section', () => {
    const e = idx.own.get('evans');
    expect(e.white.map((c) => c.id)).toEqual(['w1']);
    expect(e.plans.map((c) => c.id)).toEqual(['p1']);
    expect(e.models.map((c) => c.id)).toEqual(['g1']);
    expect(e.library.map((c) => c.id)).toEqual(['l1']);
    expect(idx.own.get('najdorf').fundamentals.map((c) => c.id)).toEqual(['f1']);
    expect(idx.own.get('kid-samisch').myGames.map((g) => g.id)).toEqual(['m1']);
  });

  it('counts drill cards and due cards per section', () => {
    expect(idx.own.get('evans').cards).toEqual({ total: 2, learned: 2, due: 1 });
  });

  it('adds up a section with everything below it', () => {
    const italian = idx.total('italian');
    expect(italian.white).toBe(1);
    expect(italian.plans).toBe(1);
    expect(italian.models).toBe(1);
    expect(italian.due).toBe(1);
    expect(idx.total('kid').black).toBe(1);
    expect(idx.total('kid').myGames).toBe(1);
  });

  it('lists what it could not place', () => {
    expect(idx.unplaced.map((c) => c.id)).toEqual(['x']);
  });

  it('gives the repertoire chapters of a section and its sub-sections', () => {
    expect(sectionChapterIds(idx, 'italian')).toEqual(['w1']);
    expect(sectionChapterIds(idx, 'kid')).toEqual(['b1']);
  });
});
