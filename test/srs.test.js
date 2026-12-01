import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { putChapter, deleteChapter, allSrs } from '../src/db.js';
import { syncSrsFromChapters, dueCards, grade } from '../src/srs.js';
import { importPgnText } from '../src/repertoire.js';
import { parseGame, fenKey } from '../src/pgn.js';

function chapter(id, pgn, orientation = 'white') {
  return { id, set: orientation, name: id, kind: 'repertoire', orientation, pgn, order: 0 };
}

// After 1.d4 Nf6 2.Nf3 d5 and 1.d4 d5 2.Nf3 Nf6 the same position is reached, White to move.
const TRANSPOSE = '1. d4 d5 (1... Nf6 2. Nf3 d5 3. c4) 2. Nf3 Nf6 3. c4 *';
const QGD = fenKey(parseGame('1. d4 d5 2. Nf3 Nf6 *').root.children[0].children[0].children[0].children[0].fen);

function isScheduled(c) {
  return Number.isFinite(c.due) && Number.isFinite(c.ease) && Number.isFinite(c.interval);
}

describe('syncSrsFromChapters', () => {
  it('gives a transposed position a valid schedule', async () => {
    await putChapter(chapter('t', TRANSPOSE));
    await syncSrsFromChapters();
    const cards = await allSrs();
    const card = cards.find((c) => c.key === QGD);
    expect(card).toBeDefined();
    expect(cards.every(isScheduled)).toBe(true);
  });

  it('keeps a transposed card gradable', async () => {
    await putChapter(chapter('t', TRANSPOSE));
    await syncSrsFromChapters();
    const card = (await allSrs()).find((c) => c.key === QGD);
    const after = await grade(card, 'good');
    expect(isScheduled(after)).toBe(true);
    expect(after.due).toBeGreaterThan(Date.now());
  });

  it('accepts every repertoire move when chapters disagree, and stays stable across syncs', async () => {
    await putChapter(chapter('a', '1. e4 e5 2. Nf3 *'));
    await putChapter(chapter('b', '1. e4 e5 2. Bc4 *'));
    await syncSrsFromChapters();
    const first = (await allSrs()).find((c) => c.san === 'Nf3' || c.san === 'Bc4');
    expect(first.moves.map((m) => m.san).sort()).toEqual(['Bc4', 'Nf3']);
    expect(first.chapterIds.sort()).toEqual(['a', 'b']);
    await syncSrsFromChapters();
    const second = (await allSrs()).find((c) => c.key === first.key);
    expect(second).toEqual(first);
  });

  it('keeps review progress across syncs', async () => {
    await putChapter(chapter('a', '1. e4 e5 2. Nf3 *'));
    await syncSrsFromChapters();
    const card = (await allSrs()).find((c) => c.san === 'e4');
    const graded = await grade(card, 'easy');
    await syncSrsFromChapters();
    const again = (await allSrs()).find((c) => c.key === card.key);
    expect(again.due).toBe(graded.due);
    expect(again.reps).toBe(1);
  });

  it('removes cards whose chapter was deleted', async () => {
    await putChapter(chapter('a', '1. e4 e5 2. Nf3 *'));
    await putChapter(chapter('b', '1. d4 d5 2. c4 *'));
    await syncSrsFromChapters();
    await deleteChapter('b');
    await syncSrsFromChapters();
    const sans = (await allSrs()).map((c) => c.san).sort();
    expect(sans).toEqual(['Nf3', 'e4']);
  });

  it('keeps a shared card when one of its chapters is deleted', async () => {
    await putChapter(chapter('a', '1. e4 e5 2. Nf3 *'));
    await putChapter(chapter('b', '1. e4 c5 2. Nf3 *'));
    await syncSrsFromChapters();
    await deleteChapter('b');
    await syncSrsFromChapters();
    const e4 = (await allSrs()).find((c) => c.san === 'e4');
    expect(e4.chapterIds).toEqual(['a']);
  });

  it('removes a card when its line is cut from the chapter', async () => {
    await putChapter(chapter('a', '1. e4 e5 2. Nf3 Nc6 3. Bb5 *'));
    await syncSrsFromChapters();
    await putChapter(chapter('a', '1. e4 e5 2. Nf3 *'));
    await syncSrsFromChapters();
    expect((await allSrs()).map((c) => c.san).sort()).toEqual(['Nf3', 'e4']);
  });

  it('schedules every position in the bundled repertoire', async () => {
    await importPgnText(readFileSync('public/data/repertoire_white.pgn', 'utf8'), 'white', { prefix: 'b' });
    await importPgnText(readFileSync('public/data/repertoire_black.pgn', 'utf8'), 'black', { prefix: 'b' });
    await syncSrsFromChapters();
    const cards = await allSrs();
    expect(cards.length).toBeGreaterThan(100);
    expect(cards.filter((c) => !isScheduled(c))).toEqual([]);
  });
});

describe('dueCards', () => {
  it('finds a shared card from either of its chapters', async () => {
    await putChapter(chapter('a', '1. e4 e5 2. Nf3 *'));
    await putChapter(chapter('b', '1. e4 c5 2. Nf3 *'));
    await syncSrsFromChapters();
    const fromB = await dueCards({ chapterIds: ['b'] });
    expect(fromB.map((c) => c.san)).toContain('e4');
  });
});
