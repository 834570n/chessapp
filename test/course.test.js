import { describe, it, expect, beforeEach } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { readCourse, sourceOf } from '../scripts/course-lines.mjs';
import { GROUPS, packShapes, unpackShapes } from '../src/lineFormat.js';
import { buildLines, isLearned, learnedLines, lineProgress, lineSteps, moveNotes, newMoves, nextLine, noteFor, OWN_GROUP, prepareLine, reviewLines, sayMove, withMarks } from '../src/course.js';
import { buildGuides } from '../src/guides.js';
import { canDrill } from '../src/guideDrills.js';
import { PATH, loadPath, updatePath } from '../src/path.js';
import { importPgnText } from '../src/repertoire.js';
import { cardMoves, grade, syncSrsFromChapters } from '../src/srs.js';
import { allSrs, putChapter, writeSrs } from '../src/db.js';
import { fenKey, mainline, treeFromMoves } from '../src/pgn.js';

const read = (name) => readFileSync(`public/data/${name}.pgn`, 'utf8');
const source = readCourse(read);
const course = JSON.parse(readFileSync('public/data/course.json', 'utf8'));
const label = (l, s) => `${l.name}: ${s.ply} ${s.san}`;

describe('the lines', () => {
  it('are built from the files as they are now (node scripts/build-course.mjs)', () => {
    expect(existsSync('public/data/course.json')).toBe(true);
    expect(course.source).toBe(sourceOf(read));
    expect(course.lines.map((l) => l.id)).toEqual(source.map((l) => l.id));
  });

  it('have different ids, a known group, a summary and a real length', () => {
    expect(new Set(source.map((l) => l.id)).size).toBe(source.length);
    for (const l of source) {
      expect(GROUPS, l.name).toContain(l.group);
      expect(l.summary?.length, l.name).toBeGreaterThan(10);
      expect(l.name.length, l.name).toBeLessThan(70);
      expect(l.steps.filter((s) => s.mine).length, l.name).toBeGreaterThan(3);
      expect(l.steps.at(-1).mine, l.name).toBe(true);
    }
  });

  it('start each opening with the line its guide says to learn first', () => {
    const first = (unit) => source.find((l) => l.unit === unit);
    expect(first('kid')).toMatchObject({ guide: 'kid', name: 'The set-up, and a home for your knight' });
    expect(first('italian')).toMatchObject({ guide: 'friedliver', name: 'Fried Liver: the king steps back, 7...Ke8' });
    // Its longer version from lines.pgn, not the shorter one of the guide.
    const storm = source.find((l) => l.name === 'The main line: close the centre, then storm');
    expect(storm.steps.at(-1).san).toBe('Nxc5');
  });

  it('cover every line of the guides you can learn', () => {
    const guides = buildGuides(read('guides')).filter((g) => g.id !== 'carokann');
    for (const g of guides) for (const l of g.lines.filter(canDrill)) {
      const sans = l.steps.slice(1).map((s) => s.san).join(' ');
      expect(source.some((x) => x.side === g.side && [sans, sans.replace(/ \S+$/, '')].some((m) => `${x.steps.map((s) => s.san).join(' ')} `.startsWith(`${m} `))), l.name).toBe(true);
    }
  });

  it('explain every move of yours, briefly enough for a phone', () => {
    for (const l of source) {
      l.steps.forEach((s, i) => {
        if (!s.mine) return;
        expect(s.text, label(l, s)).toBeTruthy();
        expect(s.text.length + (l.steps[i - 1]?.text.length || 0), label(l, s)).toBeLessThan(400);
      });
    }
  });

  it('give their reasons to the drills and practice games, for the move and the side that plays it', () => {
    const notes = moveNotes(course);
    const start = mainline(treeFromMoves([]))[0]?.fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(noteFor(notes, 'white', start, 'e2e4')).toBeTruthy();
    expect(noteFor(notes, 'black', start, 'e2e4')).toBe('');
    for (const l of source) l.steps.forEach((s) => { if (s.mine) expect(notes.get(`${l.side} ${s.before}${s.uci}`), label(l, s)).toBeTruthy(); });
  });

  it('never end in a position that is bad for you', () => {
    for (const l of course.lines) {
      const sign = PATH.find((u) => u.id === l.unit).side === 'white' ? 1 : -1;
      expect(sign * l.cp.at(-1), `${l.name} (${l.cp.at(-1)})`).toBeGreaterThan(-110);
    }
  });

  it('name master games that really follow them', () => {
    const withGame = course.lines.filter((l) => l.game);
    expect(withGame.length).toBeGreaterThan(course.lines.length * 0.7);
    for (const l of withGame) {
      const [id, at, shared] = l.game;
      const g = course.games[id];
      const played = mainline(treeFromMoves(g[6].split(' ').slice(0, at))).at(-1);
      const line = mainline(treeFromMoves(l.moves.replaceAll('?', '').split(' ').slice(0, shared))).at(-1);
      expect(fenKey(played.fen), l.name).toBe(fenKey(line.fen));
    }
  });
});

describe('arrows', () => {
  it('survive packing', () => {
    const shapes = source.flatMap((l) => l.steps.flatMap((s) => s.shapes));
    expect(unpackShapes(packShapes(shapes))).toEqual(shapes);
    expect(unpackShapes('')).toEqual([]);
  });
});

describe('with the bundled repertoire', () => {
  const load = async () => { const p = await loadPath(); return { ...p, lines: buildLines({ course, units: p.units, cards: await allSrs() }) }; };
  beforeEach(async () => {
    for (const set of ['white', 'black']) await importPgnText(read(`repertoire_${set}`), set, { prefix: 'b' });
    await syncSrsFromChapters();
  });

  it('teach the same moves as the repertoire, and all of them', async () => {
    const { lines } = await load();
    const all = [...lines.values()].flat();
    expect(all).toHaveLength(course.lines.length);
    expect(all.filter((l) => l.group === OWN_GROUP)).toEqual([]);
    for (const l of all) expect(l.own.length, l.name).toBe(course.lines.find((x) => x.id === l.id).keys.length);
    const taught = new Set(all.flatMap((l) => l.own.map((o) => o.card?.key)));
    expect((await allSrs()).filter((c) => !taught.has(c.key)).map((c) => c.san)).toEqual([]);
  });

  it('start with a whole line of the Italian, and go on with its next line', async () => {
    let { lines, state } = await load();
    const first = nextLine(lines, state);
    expect(first).toMatchObject({ unit: 'italian', group: 'Start here' });
    expect(first.own.length).toBeGreaterThan(6);
    const ready = await prepareLine(first);
    expect(ready.own.every((o) => o.card)).toBe(true);
    for (const o of ready.own) await grade(o.card, 'good');
    ({ lines, state } = await load());
    expect(lineProgress(lines.get('italian')).done).toBeGreaterThan(0);
    const next = nextLine(lines, state, { after: 'italian' });
    expect(next.unit).toBe('italian');
    expect(next.id).not.toBe(first.id);
    expect(newMoves(next)).toBeLessThan(next.own.length);
  });

  it('count what was learned before there were whole lines', async () => {
    const line = [...(await load()).lines.get('italian')][0];
    const cards = line.own.map((o) => o.card).filter(Boolean);
    for (const c of cards) await grade(c, 'good');
    const same = (await load()).lines.get('italian')[0];
    expect(newMoves(same)).toBe(line.own.length - cards.length);
  });

  it('review what is due as whole lines, each position once', async () => {
    const { lines, state } = await load();
    const ready = await prepareLine(nextLine(lines, state));
    for (const o of ready.own) await grade(o.card, 'good');
    const cards = (await allSrs()).filter((c) => c.seen);
    const reviews = reviewLines(cards, (await load()).lines);
    expect(reviews).toHaveLength(1);
    expect(reviews[0].due).toHaveLength(ready.own.length);
    expect(isLearned(reviews[0].line)).toBe(true);
    const some = reviewLines(cards.sort((a, b) => a.ply - b.ply).slice(0, 3), (await load()).lines);
    expect(some[0].until).toBe(some[0].due.at(-1).ply);
  });

  it('you have learned come with the ones you know least first', async () => {
    const { lines, state } = await load();
    expect(learnedLines(lines)).toEqual([]);
    const first = await prepareLine(nextLine(lines, state));
    for (const o of first.own) await grade(o.card, 'good');
    const second = await prepareLine(nextLine((await load()).lines, state));
    for (const o of second.own) await grade(o.card, 'good');
    const only = first.own.at(-1).card.key; // only the first line has this one
    const change = async (all, one) => { await writeSrs((await allSrs()).filter((c) => c.seen).map((c) => ({ ...c, ...all, ...(c.key === only ? one : {}) }))); return learnedLines((await load()).lines); };
    // Known least, though played last.
    expect((await change({ reps: 3, lastReview: 1000 }, { reps: 2, lastReview: 2000 }))[0]).toMatchObject({ line: { id: first.id }, solid: false });
    expect((await change({ reps: 3 }, { reps: 3 })).every((k) => k.solid)).toBe(true);
    // Played today: after the others, however well you know them.
    expect((await change({ reps: 5, lastReview: Date.now() }, { reps: 5, lastReview: 1000 }))[0].line.id).toBe(first.id);
    const known = learnedLines((await load()).lines);
    expect(known.some((k) => k.line.id === second.id)).toBe(true);
    expect(known.every((k) => isLearned(k.line))).toBe(true);
  });

  it('turn your own moves into lines, also from a position you set up', async () => {
    await putChapter({ id: 'x', set: 'white', name: 'Mine', orientation: 'white', kind: 'repertoire', order: 99, headers: {}, pgn: '[Event "Mine"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4 Bxb4 5. c3 Bf8 6. d4 *' });
    await putChapter({ id: 'y', set: 'black', name: 'Endgame', orientation: 'black', kind: 'repertoire', order: 100, headers: {}, pgn: '[Event "Endgame"]\n[SetUp "1"]\n[FEN "4k3/4p3/8/8/8/8/4P3/4K3 b - - 0 30"]\n\n30... e5 31. e4 Ke7 *' });
    await syncSrsFromChapters();
    await updatePath('italian', {});
    const own = [...(await load()).lines.values()].flat().filter((l) => l.group === OWN_GROUP);
    expect(own.map((l) => [l.name, l.sans.at(-1)])).toEqual([['Mine: 5...Bf8', 'd4'], ['Endgame: 30...e5', 'Ke7']]);
    const steps = lineSteps(own[1]);
    expect(steps.map((s) => s.number)).toEqual([undefined, '30...', '31.', '31...']);
    expect(own[1].own.map((o) => o.at)).toEqual([0, 2]);
  });

  it('stop where your chapters play something else', async () => {
    const cards = (await allSrs()).map((c) => (c.line.map((m) => m.san).join(' ') === 'e4 e5 Nf3 Nc6' ? { ...c, uci: 'f1b5', san: 'Bb5', moves: [{ uci: 'f1b5', san: 'Bb5' }] } : c));
    const { units } = await loadPath();
    const italian = buildLines({ course, units, cards }).get('italian').filter((l) => l.group !== OWN_GROUP);
    expect(italian.every((l) => l.own.length === 2 && l.sans.length === 3)).toBe(true);
    expect(cards.flatMap(cardMoves).length).toBeGreaterThan(0);
  });
});

describe('the words for a move', () => {
  const words = (moves) => sayMove(lineSteps({ own: [], sans: moves.split(' '), notes: [], marks: [], cp: [] }).at(-1));
  it('name the piece and the square', () => {
    expect(words('e4')).toBe('Play the pawn to e4');
    expect(words('e4 e5 Nf3 Nc6 Bb5')).toBe('Play the bishop to b5');
    expect(words('e4 d5 exd5')).toBe('Take the pawn on d5 with the pawn from e4');
    expect(words('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O')).toBe('Castle kingside: move the king to g1');
    expect(words('d4 d5 Nf3 Nf6 Nbd2')).toBe('Play the knight from b1 to d2');
    expect(words('e4 f5 Qh5+')).toBe('Play the queen to h5, check');
  });

  it('mark moves that throw something away', () => {
    const steps = [0, 20, 10, 15, 180].map((cp, i) => ({ cp, mark: '', mine: i % 2 === 1 }));
    expect(withMarks(steps, 'white').map((s) => s.mark)).toEqual(['', '', '', '', '?']);
  });
});
