import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PATH, unitOf, loadPath, updatePath, pathReviews, nextUnit } from '../src/path.js';
import { importPgnText } from '../src/repertoire.js';
import { syncSrsFromChapters, grade } from '../src/srs.js';
import { allChapters, allSrs } from '../src/db.js';
import { treeFromMoves, mainline } from '../src/pgn.js';
import { section } from '../src/openingMap.js';

const played = (c) => [...c.line.map((m) => m.san), c.san].join(' ');
async function setup() {
  for (const set of ['white', 'black']) await importPgnText(readFileSync(`public/data/repertoire_${set}.pgn`, 'utf8'), set, { prefix: 'b' });
  await syncSrsFromChapters();
}

describe('the path', () => {
  it('names real sections and gives each opening a legal, readable plan', () => {
    for (const u of PATH) {
      for (const id of u.sections) expect(section(id), `${u.id}: ${id}`).toBeTruthy();
      const sans = u.plan.moves.split(' ');
      expect(mainline(treeFromMoves(sans)).length - 1, u.id).toBe(sans.length);
      expect(u.plan.text.length).toBeLessThan(260);
      for (const [from, to] of u.plan.shapes) expect(`${from}${to || from}`).toMatch(/^([a-h][1-8]){2}$/);
    }
  });

  it('has a place for every bundled chapter', async () => {
    await setup();
    const { units } = await loadPath();
    const placed = [...units.values()].flatMap((e) => e.chapterIds);
    expect(placed.sort()).toEqual((await allChapters()).map((c) => c.id).sort());
  });

  it('puts chapters it does not know with the last opening of their colour', () => {
    expect(unitOf('white', null).id).toBe('whiteother');
    expect(unitOf('black', 'najdorf').id).toBe('blackother');
    expect(unitOf('black', 'kid-samisch').id).toBe('kid');
  });
});

describe('what is started', () => {
  it('is the Italian for a new player', async () => {
    await setup();
    const { state } = await loadPath();
    expect(state).toEqual({ italian: { stage: 1, paused: false } });
    expect(nextUnit(state).id).toBe('italianblack');
  });

  it('is what a player already began in the drills', async () => {
    await setup();
    const cards = await allSrs();
    for (const moves of ['e4', 'e4 c5 c3']) await grade(cards.find((c) => played(c) === moves), 'good');
    expect(Object.keys((await loadPath()).state)).toEqual(['italian', 'sicilian']);
  });

  it('keeps the reviews of a paused opening away, except positions another one needs', async () => {
    await setup();
    await updatePath('kid', {});
    const cards = await allSrs();
    for (const moves of ['e4', 'd4 Nf6', 'd4 Nf6 c4 g6']) await grade(cards.find((c) => played(c) === moves), 'good');
    const now = Date.now() + 40 * 864e5;
    const due = async (opts) => { const { units, state } = await loadPath(); return pathReviews(units, state, { now, ...opts }).map(played).sort(); };
    expect(await due()).toEqual(['d4 Nf6', 'd4 Nf6 c4 g6', 'e4']);
    expect(await due({ side: 'white' })).toEqual(['e4']);
    await updatePath('kid', { paused: true });
    expect(await due()).toEqual(['e4']);
    await updatePath('london', {});
    expect(await due()).toEqual(['d4 Nf6', 'e4']);
  });
});
