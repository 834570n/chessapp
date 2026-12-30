import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { putChapter, deleteChapter, allSrs, putSrs, exportBackup, applySynced, chaptersBySet } from '../src/db.js';
import { syncSrsFromChapters, grade } from '../src/srs.js';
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

  it('teaches a position again when its move was replaced, and only then', async () => {
    await putChapter(chapter('a', '1. e4 e5 2. Nf3 Nc6 3. Bb5 *'));
    await syncSrsFromChapters();
    for (const c of await allSrs()) await grade(c, 'good');
    await putChapter(chapter('a', '1. e4 e5 2. Nf3 (2. Nc3) 2... Nc6 3. Bc4 *'));
    await syncSrsFromChapters();
    const seen = Object.fromEntries((await allSrs()).map((c) => [c.san, c.seen]));
    expect(seen).toEqual({ e4: true, Nf3: true, Bc4: false });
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

// Versions before December 2026 stored positions shared between chapters without a schedule.
// The third successful review then gave them no due date, and they never came back.
describe('unchanged chapters', () => {
  const san = async (key) => (await allSrs()).find((c) => c.key === key)?.san;

  it('are not read again until one changes or data comes in from elsewhere', async () => {
    await importPgnText('[Event "A"]\n\n1. e4 e5 2. Nf3 *', 'white');
    await syncSrsFromChapters();
    const start = fenKey(parseGame('*').root.fen);
    const card = (await allSrs()).find((c) => c.key === start);
    await putSrs({ ...card, san: 'x' });
    await syncSrsFromChapters();
    expect(await san(start)).toBe('x');

    await applySynced(await exportBackup(), []);
    await syncSrsFromChapters();
    expect(await san(start)).toBe('e4');

    const [ch] = await chaptersBySet('white');
    await putChapter({ ...ch, pgn: ch.pgn.replace('e4', 'd4').replace('e5', 'd5') });
    await syncSrsFromChapters();
    expect(await san(start)).toBe('d4');
  });
});

describe('cards damaged by the old shared-position bug', () => {
  const setUp = async (fields) => {
    await putChapter(chapter('a', '1. e4 e5 2. Nf3 *'));
    await putChapter(chapter('b', '1. e4 c5 2. Nf3 *'));
    await syncSrsFromChapters();
    const e4 = (await allSrs()).find((c) => c.san === 'e4');
    const { due, interval, ease, reps, lapses, seen, ...position } = e4;
    await putSrs({ ...position, ...fields });
    await syncSrsFromChapters();
    return () => allSrs().then((l) => l.find((c) => c.san === 'e4'));
  };

  it('brings back a card that had stopped coming up, keeping its history', async () => {
    const e4 = await setUp({ due: NaN, interval: NaN, ease: NaN, reps: 3, seen: true, lastReview: 5 });
    expect((await allSrs()).filter((c) => c.seen && c.due <= Date.now()).map((c) => c.san)).toEqual(['e4']);
    expect(await e4()).toMatchObject({ reps: 3, lastReview: 5, seen: true });
    const after = await grade(await e4(), 'good');
    expect(isScheduled(after)).toBe(true);
    expect(after.interval).toBeGreaterThan(4);
  });

  it('repairs a card before it gets stuck, without changing its due date', async () => {
    const due = Date.now() + 1e8;
    const e4 = await setUp({ due, interval: 4, ease: NaN, reps: 2, seen: true });
    expect(await e4()).toMatchObject({ due, interval: 4, reps: 2, ease: 2.5 });
    expect(isScheduled(await grade(await e4(), 'good'))).toBe(true);
  });

  it('repairs a card that was never reviewed, and one restored from a backup file', async () => {
    let e4 = await setUp({});
    expect(await e4()).toMatchObject({ seen: false, ease: 2.5, interval: 0, reps: 0, lapses: 0 });
    e4 = await setUp({ due: null, interval: null, ease: null, reps: 4, seen: true });
    expect(isScheduled(await e4())).toBe(true);
  });

  it('keeps a shared starting position coming back through many reviews', async () => {
    const e4 = await setUp({});
    for (let i = 0; i < 6; i++) await grade(await e4(), 'good');
    expect(isScheduled(await e4())).toBe(true);
  });
});
