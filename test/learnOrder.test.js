import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { learnOrder } from '../src/learnOrder.js';
import { importPgnText } from '../src/repertoire.js';
import { dueCards, syncSrsFromChapters, grade } from '../src/srs.js';
import { allChapters } from '../src/db.js';
import { loadSectionIndex, sectionChapterIds } from '../src/sectionIndex.js';

async function sessions(count, { section = null, color = null } = {}) {
  for (const set of ['white', 'black']) await importPgnText(readFileSync(`public/data/repertoire_${set}.pgn`, 'utf8'), set, { prefix: 'b' });
  await syncSrsFromChapters();
  const idx = await loadSectionIndex();
  const chapterIds = section ? sectionChapterIds(idx, section) : null;
  const orderOf = new Map((await allChapters()).map((c) => [c.id, c.order]));
  const order = learnOrder({ sectionOf: idx.chapterSectionOf, orderOf, chapterIds });
  return dueCards({ chapterIds, color, order, limit: 1000, includeNew: count * 10 });
}
const played = (c) => [...c.line.map((m) => m.san), c.san].join(' ');

describe('learnOrder', () => {
  it('starts with the Italian from both sides', async () => {
    const first = (await sessions(1)).map(played);
    expect(first.slice(0, 6)).toEqual([
      'e4', 'e4 e5 Nf3', 'e4 e5 Nf3 Nc6 Bc4', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1']);
    expect(first.slice(6)).toEqual(['e4 e5', 'e4 e5 Nf3 Nc6', 'e4 e5 Nf3 Nc6 Bc4 Bc5', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6']);
  });

  it('starts the King\'s Indian with the King\'s Indian set-up', async () => {
    const first = (await sessions(1, { section: 'kid' })).map(played);
    expect(first.slice(0, 6)).toEqual([
      'd4 Nf6', 'd4 Nf6 c4 g6', 'd4 Nf6 c4 g6 Nc3 Bg7', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6',
      'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5']);
  });

  it('teaches the rare first moves after the main openings', async () => {
    const cards = await sessions(100);
    const at = (moves) => cards.findIndex((c) => played(c) === moves);
    for (const rare of ['f4 d5', 'b3 e5', 'g3 e5', 'b4 e5', 'e4 Nc6 Nf3']) {
      for (const main of ['e4 c5 c3', 'e4 e6 d4', 'd4 Nf6 Bf4 g6', 'e4 e5 Nf3 Nc6 Bb5 a6']) expect(at(rare), `${rare} after ${main}`).toBeGreaterThan(at(main));
    }
  });

  it('gives every move in the first five sessions a reason', async () => {
    const { buildGuides } = await import('../src/guides.js');
    const { guideNotes } = await import('../src/guideDrills.js');
    const { Chess } = await import('chess.js');
    const { fenKey } = await import('../src/pgn.js');
    const guides = buildGuides(readFileSync('public/data/guides.pgn', 'utf8'));
    const bare = (await sessions(5)).filter((c) => {
      const ch = new Chess(c.fen);
      ch.move(c.san);
      return !c.comment && !guideNotes(guides, { side: c.color }).get(fenKey(ch.fen()));
    });
    expect(bare.map(played)).toEqual([]);
  });

  it('keeps reviews that are due ahead of new moves', async () => {
    const [card] = (await sessions(100)).slice(-1);
    await grade(card, 'again');
    const later = Date.now() + 3600e3;
    const now = Date.now;
    Date.now = () => later;
    try { expect((await sessions(1))[0].key).toBe(card.key); } finally { Date.now = now; }
  });
});

describe('notes shown as the reason for a move', () => {
  it('never describe how a chapter was made', () => {
    for (const set of ['white', 'black']) expect(readFileSync(`public/data/repertoire_${set}.pgn`, 'utf8').replace(/\s+/g, ' ')).not.toMatch(/gap finder/i);
  });
});
