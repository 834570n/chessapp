import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fetchStudy, readLines, readPasted, saveLines, studyLink, treeLines, weigh } from '../src/importLines.js';
import { buildLines, IMPORT_GROUP, lineSteps } from '../src/course.js';
import { allChapters, allSrs, putChapter, setSetting, wipeAll } from '../src/db.js';
import { loadPath } from '../src/path.js';
import { planLine, stageLines } from '../src/plan.js';
import { parseGame } from '../src/pgn.js';
import { grade } from '../src/srs.js';
import { addOpenings, loadTraining, needsChoice } from '../src/training.js';

const course = JSON.parse(readFileSync('public/data/course.json', 'utf8'));
const STUDY = `[Event "My Ruy: Exchange"]
[Result "*"]
[Variant "Standard"]
[StudyName "My Ruy"]
[ChapterName "Exchange"]
[ChapterURL "https://lichess.org/study/abcdefgh/ABCDEFGH"]
[Orientation "white"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 { Pins nothing yet. [%cal Gb5c6] } 3... a6 4. Bxc6 (4. Qe2?? axb5) 4... dxc6 (4... bxc6 5. d4) 5. O-O f6 *

[Event "My Ruy: Empty"]
[StudyName "My Ruy"]
[ChapterName "Empty"]
[Orientation "white"]

*

[Event "My Ruy: Odd"]
[Variant "Crazyhouse"]
[ChapterName "Odd"]

1. e4 e5 *`;
const load = async () => { const p = await loadPath(); return { ...p, lines: buildLines({ course, units: p.units, imports: p.imports, cards: await allSrs() }) }; };
const mine = (lines) => [...lines.values()].flat().filter((l) => l.imported);

describe('reading', () => {
  it('knows links to a study, or to one chapter of it', () => {
    expect(studyLink(' https://lichess.org/study/8rTFQ9UE ')).toEqual({ study: '8rTFQ9UE', chapter: null });
    expect(studyLink('lichess.org/study/embed/8rTFQ9UE/KvQ8VVha#3')).toEqual({ study: '8rTFQ9UE', chapter: 'KvQ8VVha' });
    for (const no of ['https://lichess.org/study/by/someone', 'https://lichess.org/study/all/hot', 'https://lichess.org/abcdefgh', 'https://evil.org/study/8rTFQ9UE', '1. e4']) expect(studyLink(no), no).toBe(null);
  });

  it('fetches a study, and says what is wrong when it cannot', async () => {
    let asked;
    const fetchFn = async (url) => { asked = url; return { ok: true, status: 200, text: async () => STUDY }; };
    expect((await readPasted('lichess.org/study/8rTFQ9UE', { fetchFn })).items.map((i) => i.name)).toEqual(['My Ruy: Exchange']);
    expect(asked).toMatch(/^https:\/\/lichess\.org\/api\/study\/8rTFQ9UE\.pgn\?/);
    await expect(fetchStudy({ study: 'x' }, { fetchFn: async () => ({ ok: false, status: 404 }) })).rejects.toThrow('does not share');
    await expect(fetchStudy({ study: 'x' }, { fetchFn: async () => { throw new TypeError(); } })).rejects.toThrow('Could not reach');
    await expect(readPasted('https://www.chess.com/library/x')).rejects.toThrow('Only links to a Lichess study');
    await expect(readPasted('hello there')).rejects.toThrow('No chess moves');
    await expect(readPasted(' ')).rejects.toThrow('Paste some moves');
  });

  it('leaves out empty chapters and other kinds of chess', () => {
    const { items, skipped } = readLines(STUDY);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ side: 'white', sure: true, whole: false, stopped: '' });
    expect(skipped).toBe(2);
  });

  it('takes bare moves, several lines under each other, and guesses the side', () => {
    const { items } = readLines('1. e4 c6 2. d4 d5\n1. d4 Nf6 2. c4 {1. a\n1. b} e6 3. Nc3');
    expect(items.map((i) => [i.name, i.named, i.side, i.sure])).toEqual([['My lines', false, 'black', false], ['My lines', false, 'white', false]]);
    expect(readLines('1. e4 e5 (1... c5) 2. Nf3 Nc6').items[0].side).toBe('white');
  });

  it('says where a line breaks off, and reads a set-up position without its SetUp header', () => {
    expect(readLines('1. e4 e5 2. Ke3 Nc6').items[0].stopped).toBe('Ke3');
    expect(readLines('[FEN "4k3/4p3/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 e5').items[0].start).toMatch(/^4k3/);
    expect(readLines('[FEN "nonsense"]\n\n1. e4 e5').items).toHaveLength(0);
  });

  it('follows every line to your last move on it', () => {
    const { root } = parseGame('1. e4 e5 (1... c5 2. Nf3 d6) 2. Nf3 (2. Bc4) 2... Nc6 *');
    expect(treeLines(root, 'white').map((l) => [l.name, l.moves.map((n) => n.san).join(' ')])).toEqual([['', 'e4 e5 Nf3'], ['2.Bc4', 'e4 e5 Bc4'], ['1...c5', 'e4 c5 Nf3']]);
  });
});

describe('learning them', () => {
  beforeEach(async () => { await wipeAll(); await setSetting('training', { plan: 'chosen', openings: [] }); });

  it('is enough for a new player to start with, in the order of the file', async () => {
    expect(await needsChoice()).toBe(true);
    expect(await saveLines(readLines(STUDY).items)).toEqual({ chapters: 1, lines: 2 });
    expect(await needsChoice()).toBe(false);
    const { lines, state } = await load();
    expect(Object.keys(state)).toHaveLength(1);
    expect(mine(lines).map((l) => [l.name, l.sans.join(' ')])).toEqual([['Exchange', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'], ['Exchange: 4...bxc6', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 bxc6 d4']]);
    expect(mine(lines).every((l) => l.group === IMPORT_GROUP && l.own.every((o) => o.card))).toBe(true);
    const step = lineSteps(mine(lines)[0])[5];
    expect([step.text, step.shapes]).toEqual(['Pins nothing yet.', [{ brush: 'green', orig: 'b5', dest: 'c6' }]]);
    // A move marked as a blunder is not an answer to learn.
    expect((await allSrs()).flatMap((c) => c.moves).some((m) => m.san === 'Qe2')).toBe(false);
    const { stages } = await loadTraining();
    expect(planLine(lines, state, stages).name).toBe('Exchange');
    expect(stageLines(lines, stages).map((s) => s.stage.id)).toEqual(['own']);
  });

  it('keeps them when openings are added, and puts them first', async () => {
    await saveLines(readLines(STUDY).items);
    global.fetch = async (f) => ({ ok: true, text: async () => readFileSync(`public/${f}`, 'utf8') });
    await addOpenings(['french']);
    const { stages } = await loadTraining();
    const { lines, state } = await load();
    expect(mine(lines)).toHaveLength(2);
    expect(planLine(lines, state, stages).imported).toBe(true);
    expect(stageLines(lines, stages).length).toBeGreaterThan(2);
  });

  it('never touches another chapter, and updates only its own', async () => {
    const own = { id: 'u-white-my-ruy-exchange', set: 'white', name: 'My Ruy: Exchange', orientation: 'white', kind: 'repertoire', order: 7, headers: {}, pgn: '[Event "My Ruy: Exchange"]\n\n1. e4 e5 2. Nc3 *' };
    await putChapter(own);
    await saveLines([]); // makes the cards
    await grade((await allSrs()).find((c) => c.san === 'e4'), 'good');
    const before = (await allSrs()).find((c) => c.san === 'e4');
    const [item] = readLines(STUDY).items;
    expect(weigh(item, await allChapters(), await allSrs())).toMatchObject({ lines: 3, replaces: false, differs: 1 });
    await saveLines([item]);
    expect((await allChapters()).find((c) => c.id === own.id)).toEqual(own);
    const after = (await allSrs()).find((c) => c.san === 'e4');
    for (const k of ['due', 'interval', 'ease', 'reps', 'seen', 'uci', 'chapterId']) expect(after[k], k).toEqual(before[k]);
    const [again] = readLines(STUDY).items;
    expect(weigh(again, await allChapters(), await allSrs()).replaces).toBe(true);
    await saveLines([again]);
    expect(await allChapters()).toHaveLength(2);
  });

  it('gives pasted lines without a name a new one each time', async () => {
    await saveLines(readLines('1. e4 c5 2. c3\n1. e4 c6 2. d4').items);
    await saveLines(readLines('1. e4 e6 2. d4').items);
    expect((await allChapters()).map((c) => c.name)).toEqual(['My lines', 'My lines 2', 'My lines 3']);
  });

  it('teaches several chapters in the order of the file', async () => {
    await saveLines(readLines(['a3', 'a4', 'h3'].map((m) => `[Event "${m}"]\n[Orientation "white"]\n\n1. e4 e5 2. Nf3 Nc6 3. ${m} *`).join('\n\n')).items);
    expect(mine((await load()).lines).map((l) => l.name)).toEqual(['a3', 'a4', 'h3']);
  });

  it('uses the course’s own line when it is the same one', async () => {
    const l = course.lines.find((x) => x.unit === 'italian');
    await saveLines(readLines(l.moves.replace(/\?/g, '')).items.map((i) => ({ ...i, side: 'white' })));
    const { lines } = await load();
    expect(mine(lines).map((x) => x.id)).toEqual([l.id]);
  });
});
