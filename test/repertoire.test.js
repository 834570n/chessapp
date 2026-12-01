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

import { createChapter, addLineToChapter, readPosition } from '../src/repertoire.js';
import { getChapter } from '../src/db.js';
import { parseGame as parse, START_FEN as START } from '../src/pgn.js';

describe('createChapter', () => {
  it('creates an empty chapter with the set colour', async () => {
    const ch = await createChapter('black', 'B9 Scandinavian');
    const saved = await getChapter(ch.id);
    expect(saved).toMatchObject({ set: 'black', name: 'B9 Scandinavian', orientation: 'black', kind: 'repertoire' });
    expect(parse(saved.pgn).headers.Event).toBe('B9 Scandinavian');
  });

  it('starts from a set-up position', async () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    const ch = await createChapter('plans', 'Pawn ending', { fen });
    const { root, headers } = parse((await getChapter(ch.id)).pgn);
    expect(headers.SetUp).toBe('1');
    expect(root.fen).toBe(fen);
  });

  it('refuses a name another chapter in the set already has', async () => {
    await createChapter('white', 'W9');
    await expect(createChapter('white', 'W9')).rejects.toThrow(/already/);
  });
});

describe('addLineToChapter', () => {
  it('merges a line, saves it, and reports what was added', async () => {
    const ch = await createChapter('white', 'W9');
    await addLineToChapter(ch.id, parse('1. e4 e5 2. Nf3 *').root);
    const r = await addLineToChapter(ch.id, parse('1. e4 c5 2. Nf3 *').root);
    expect(r.added).toBe(2);
    expect((await getChapter(ch.id)).pgn).toContain('(1... c5 2. Nf3)');
  });

  it('returns null when the line starts from a position the chapter never reaches', async () => {
    const ch = await createChapter('white', 'W9');
    const line = parse('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 *').root;
    expect(await addLineToChapter(ch.id, line)).toBeNull();
  });
});

describe('readPosition', () => {
  it('reads a FEN', () => {
    const r = readPosition('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
    expect(r.root.fen).toBe('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
  });

  it('reads PGN moves with variations', () => {
    const r = readPosition('1. e4 e5 (1... c5) 2. Nf3');
    expect(r.root.fen).toBe(START);
    expect(r.root.children[0].children.map((c) => c.san)).toEqual(['e5', 'c5']);
  });

  it('rejects text that is neither', () => {
    expect(() => readPosition('hello there')).toThrow(/FEN or PGN/);
  });

  it('rejects an impossible FEN', () => {
    expect(() => readPosition('8/8/8/8/8/8/8/8 w - - 0 1')).toThrow();
  });
});

import { mergedRepertoire } from '../src/repertoire.js';
import { putChapter as put } from '../src/db.js';

describe('mergedRepertoire', () => {
  it('combines every chapter of one colour into one tree', async () => {
    await put({ id: 'a', set: 'white', name: 'A', kind: 'repertoire', orientation: 'white', pgn: '1. e4 e5 2. Nf3 *' });
    await put({ id: 'b', set: 'white', name: 'B', kind: 'repertoire', orientation: 'white', pgn: '1. e4 c5 2. Nf3 *' });
    await put({ id: 'c', set: 'black', name: 'C', kind: 'repertoire', orientation: 'black', pgn: '1. d4 d5 *' });
    await put({ id: 'd', set: 'white', name: 'D model game', kind: 'game', orientation: 'white', pgn: '1. d4 d5 *' });
    const root = await mergedRepertoire('white');
    expect(root.children.map((c) => c.san)).toEqual(['e4']);
    expect(root.children[0].children.map((c) => c.san)).toEqual(['e5', 'c5']);
  });
});

describe('createChapter from moves', () => {
  it('starts the chapter with the given moves, so it lands in that section', async () => {
    const ch = await createChapter('white', 'My Evans sidelines', { moves: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4' });
    const { root } = parse((await getChapter(ch.id)).pgn);
    let n = root; const sans = [];
    while (n.children.length) { n = n.children[0]; sans.push(n.san); }
    expect(sans).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4']);
  });
});
