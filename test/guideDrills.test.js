import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildGuides } from '../src/guides.js';
import { canDrill, planDrills, prepareGuideDrill, guideChapterId, guideNotes } from '../src/guideDrills.js';
import { importPgnText, repertoireIndex } from '../src/repertoire.js';
import { dueCards, syncSrsFromChapters } from '../src/srs.js';
import { allSrs, getChapter } from '../src/db.js';
import { fenKey } from '../src/pgn.js';

const guides = buildGuides(readFileSync('public/data/guides.pgn', 'utf8'));
const guide = (id) => guides.find((g) => g.id === id);
const load = async () => {
  for (const set of ['white', 'black']) await importPgnText(readFileSync(`public/data/repertoire_${set}.pgn`, 'utf8'), set, { prefix: 'b' });
};

describe('planDrills', () => {
  it('leaves out model games and lines that show your own mistake', () => {
    const skipped = guides.flatMap((g) => g.lines.filter((l) => !canDrill(l)).map((l) => l.name));
    expect(skipped).toContain('Trap to avoid: 3...Nd4 and the free pawn');
    expect(skipped).toContain('Trap: smothered mate on move 6');
    expect(skipped.some((n) => /Carlsen/.test(n))).toBe(true);
    expect(skipped).not.toContain('The slow Italian: 3...Nf6 4.d3 Be7');
  });

  it.each(guides.map((g) => g.id).filter((id) => id !== 'carokann'))('finds no disagreement between the %s guide and the repertoire', async (id) => {
    await load();
    const g = guide(id);
    expect(planDrills(g, g.lines, await repertoireIndex(g.side)).conflicts).toEqual([]);
  });

  // The Caro-Kann guide compares systems, so it may show two answers to one position.
  it.each(guides.map((g) => g.id).filter((id) => id !== 'carokann'))('gives one move of yours per position in the %s guide', (id) => {
    const g = guide(id);
    const seen = new Map();
    for (const l of g.lines.filter(canDrill)) {
      l.steps.slice(0, -1).forEach((s, i) => {
        if (s.fen.split(' ')[1] !== g.side[0]) return;
        const key = fenKey(s.fen);
        const san = l.steps[i + 1].san;
        expect(seen.get(key) ?? san, `${l.name}, move ${s.ply + 1}`).toBe(san);
        seen.set(key, san);
      });
    }
  });

  it('stops where the repertoire plays something else', async () => {
    await load();
    const g = guide('carokann');
    const plan = planDrills(g, g.lines, await repertoireIndex('black'));
    expect(plan.conflicts.map((c) => c.san)).toEqual(['c6']);
    expect(plan.conflicts[0].expected).toEqual(['e5']);
    expect(plan.missing).toEqual([]);
  });
});

describe('prepareGuideDrill', () => {
  it('adds the missing moves once, in a chapter of their own, and drills only the guide', async () => {
    await load();
    await syncSrsFromChapters();
    const g = guide('italian');
    const plan = await prepareGuideDrill(g);
    expect(plan.missing.length).toBeGreaterThan(0);
    const added = await getChapter(guideChapterId(g));
    expect(added).toMatchObject({ set: 'white', orientation: 'white', kind: 'repertoire', name: `Guide: ${g.name}` });
    const again = await prepareGuideDrill(g);
    expect(again.missing).toEqual([]);
    expect(new Set(again.keys)).toEqual(new Set(plan.keys));
    const cards = await allSrs();
    for (const k of plan.keys) expect(cards.some((c) => c.key === k && c.color === 'white')).toBe(true);
    const session = await dueCards({ keys: plan.keys, limit: 500, includeNew: 500 });
    expect(new Set(session.map((c) => c.key))).toEqual(new Set(plan.keys));
  });

  it('teaches the main line first, and the first moves of every line before the deep ones', async () => {
    const { keys } = await prepareGuideDrill(guide('italian'));
    const first = await dueCards({ keys });
    expect(first.slice(0, 7).map((c) => c.san)).toEqual(['e4', 'Nf3', 'Bc4', 'd3', 'O-O', 'Re1', 'c3']);
    const all = await dueCards({ keys, limit: 500, includeNew: 500 });
    const deep = all.findIndex((c) => c.ply >= 14);
    expect(all.slice(deep).every((c) => c.ply >= 14)).toBe(true);
  });

  it('can prepare a single line and add another to the same chapter later', async () => {
    const g = guide('italianblack');
    const one = await prepareGuideDrill(g, [g.lines[0]]);
    const all = await prepareGuideDrill(g);
    expect(all.keys.length).toBeGreaterThan(one.keys.length);
    expect((await prepareGuideDrill(g)).missing).toEqual([]);
  });
});

describe('guideNotes', () => {
  it('finds the explanation of a position', () => {
    const notes = guideNotes(guides);
    const g = guide('italian');
    const step = g.lines[0].steps.find((s) => s.key);
    expect(notes.get(fenKey(step.fen)).text).toBeTruthy();
    expect(notes.get(fenKey(step.fen)).shapes.length).toBeGreaterThan(0);
  });

  it('prefers the guide being drilled, then guides for the side you play', () => {
    const bc4 = guide('italian').lines[0].steps[5];
    const text = (opts) => guideNotes(guides, opts).get(fenKey(bc4.fen)).text;
    expect(text({ side: 'white', first: 'italian' })).toBe(bc4.text);
    expect(text({ side: 'black' })).toBe(guide('italianblack').lines[0].steps[5].text);
  });
});
