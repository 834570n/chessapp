import { describe, it, expect } from 'vitest';
import { chaptersBySet } from '../src/db.js';
import { importPgnText } from '../src/repertoire.js';

const chapterPgn = (event, moves) => `[Event "${event}"]\n[Result "*"]\n\n${moves} *\n`;

describe('importPgnText', () => {
  it('replaces a bundled chapter that has the same name', async () => {
    await importPgnText(chapterPgn('W1 Evans Gambit', '1. e4 e5'), 'white', { prefix: 'b' });
    await importPgnText(chapterPgn('W1 Evans Gambit', '1. e4 e5 2. Nf3'), 'white');
    const list = await chaptersBySet('white');
    expect(list).toHaveLength(1);
    expect(list[0].pgn).toContain('2. Nf3');
  });

  it('keeps chapters with different names apart', async () => {
    await importPgnText(chapterPgn('A', '1. e4'), 'white', { prefix: 'b' });
    await importPgnText(chapterPgn('B', '1. d4'), 'white');
    expect((await chaptersBySet('white')).map((c) => c.name).sort()).toEqual(['A', 'B']);
  });

  it('marks a chapter Black from its Orientation tag', async () => {
    await importPgnText(`[Event "X"]\n[Orientation "black"]\n\n1. e4 c5 *\n`, 'white');
    expect((await chaptersBySet('white'))[0].orientation).toBe('black');
  });
});
