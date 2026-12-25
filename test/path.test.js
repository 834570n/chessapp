import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PATH, unitOf, loadPath, updatePath, pathCards, todaySession, stageProgress, nextUnit, TODAY } from '../src/path.js';
import { importPgnText } from '../src/repertoire.js';
import { syncSrsFromChapters, grade } from '../src/srs.js';
import { allChapters, allSrs, setSetting } from '../src/db.js';
import { treeFromMoves, mainline } from '../src/pgn.js';
import { section } from '../src/openingMap.js';

const played = (c) => [...c.line.map((m) => m.san), c.san].join(' ');
async function setup() {
  for (const set of ['white', 'black']) await importPgnText(readFileSync(`public/data/repertoire_${set}.pgn`, 'utf8'), set, { prefix: 'b' });
  await syncSrsFromChapters();
}
const cardsNow = async (opts = {}) => { const { units, state, order } = await loadPath(); return pathCards(units, state, { order, ...opts }); };
const learn = async (list) => { for (const { card } of list) await grade(card, 'good'); };

describe('the path', () => {
  it('names real sections and gives each opening a legal, readable plan', () => {
    for (const u of PATH) {
      for (const id of [...u.sections, ...(u.first || [])]) expect(section(id), `${u.id}: ${id}`).toBeTruthy();
      const sans = u.plan.moves.split(' ');
      expect(mainline(treeFromMoves(sans)).length - 1, u.id).toBe(sans.length);
      expect(u.plan.text.length).toBeLessThan(260);
      for (const [from, to] of u.plan.shapes) expect(`${from}${to || from}`).toMatch(/^([a-h][1-8]){2}$/);
    }
  });

  it('has a place for every bundled chapter, and stage 1 stays small', async () => {
    await setup();
    const { units } = await loadPath();
    const placed = [...units.values()].flatMap((e) => e.chapterIds);
    expect(placed.sort()).toEqual((await allChapters()).map((c) => c.id).sort());
    for (const [id, e] of units) {
      const [first] = stageProgress(e);
      expect(first.total, id).toBeGreaterThan(3);
      expect(first.total, id).toBeLessThan(21);
    }
  });

  it('puts chapters it does not know with the last opening of their colour', () => {
    expect(unitOf('white', null).id).toBe('whiteother');
    expect(unitOf('black', 'najdorf').id).toBe('blackother');
    expect(unitOf('black', 'kid-samisch').id).toBe('kid');
  });
});

describe('the session for today', () => {
  it('starts a new player with a few Italian moves and its plan', async () => {
    await setup();
    const { units, state } = await loadPath();
    expect(state).toEqual({ italian: { stage: 1, paused: false } });
    const s = todaySession(await cardsNow(), units);
    expect(s).toMatchObject({ reviews: 0, fresh: TODAY.fresh, idea: 'italian' });
    expect(s.cards.map(played).slice(0, 3)).toEqual(['e4', 'e4 e5 Nf3', 'e4 e5 Nf3 Nc6 Bc4']);
  });

  it('gives no new moves beyond the stage until it is added', async () => {
    await setup();
    await learn((await cardsNow()).fresh);
    expect((await cardsNow()).fresh).toEqual([]);
    expect(nextUnit((await loadPath()).state).id).toBe('italianblack');
    await updatePath('italian', { stage: 2 });
    expect((await cardsNow()).fresh.length).toBeGreaterThan(0);
  });

  it('teaches the King’s Indian set-up first', async () => {
    await setup();
    await setSetting('openingPath', { kid: { stage: 1, paused: false } });
    expect((await cardsNow()).fresh.map((f) => played(f.card)).slice(0, 6)).toEqual([
      'd4 Nf6', 'd4 Nf6 c4 g6', 'd4 Nf6 c4 g6 Nc3 Bg7', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6',
      'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5']);
  });

  it('keeps the reviews of a paused opening away, except positions another one needs', async () => {
    await setup();
    await updatePath('kid', {});
    await learn((await cardsNow()).fresh);
    const now = Date.now() + 40 * 864e5;
    const all = (await cardsNow({ now })).due;
    await updatePath('kid', { paused: true });
    const left = (await cardsNow({ now })).due;
    expect(left.length).toBeLessThan(all.length);
    expect(left.every((c) => c.color === 'white')).toBe(true);
    await updatePath('london', {});
    expect((await cardsNow({ now })).due.map(played)).toContain('d4 Nf6');
  });

  it('starts the openings a player already began', async () => {
    await setup();
    const cards = await allSrs();
    for (const moves of ['e4', 'e4 c5 c3']) await grade(cards.find((c) => played(c) === moves), 'good');
    expect(Object.keys((await loadPath()).state)).toEqual(['italian', 'sicilian']);
  });
});
