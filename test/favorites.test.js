// "My openings": shortcuts at the top of Openings that never touch the plan or any progress.
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { allChapters, allSrs, exportBackup, getSetting, setSetting, wipeAll } from '../src/db.js';
import { bySide, loadFavorites, notInPlan, suggested, swapFavorites, toggleFavorite } from '../src/favorites.js';
import { GUIDES } from '../src/guides.js';
import { section } from '../src/openingMap.js';
import { PATH, WHOLE_COURSE, unit } from '../src/path.js';
import { seedIfNeeded } from '../src/repertoire.js';
import { syncSrsFromChapters } from '../src/srs.js';
import { STARTERS, keptAtHand } from '../src/starters.js';
import { addOpenings, startTraining, takeWholeCourse } from '../src/training.js';

const read = (f) => readFileSync(`public/${f}`, 'utf8');
globalThis.fetch = async (f) => ({ ok: true, text: async () => read(f), json: async () => JSON.parse(read(f)) });
const options = STARTERS.flatMap((s) => s.options);

beforeEach(async () => { await wipeAll(); await startTraining(); await seedIfNeeded(); });

describe('the star', () => {
  it('keeps the pins of the whole course, and adds to and takes off them without touching anything else', async () => {
    await takeWholeCourse();
    await syncSrsFromChapters();
    const before = await exportBackup();
    expect(await loadFavorites()).toEqual(['friedliver', 'evans', 'dubov', 'kid']);
    expect(await toggleFavorite('ruy')).toBe(true);
    expect(await toggleFavorite('dubov')).toBe(false);
    expect(await loadFavorites()).toEqual(['friedliver', 'evans', 'kid', 'ruy']);
    const after = await exportBackup();
    expect(after.chapters).toEqual(before.chapters);
    expect(after.srs).toEqual(before.srs);
    const { focusSections, settingTimes, ...rest } = after.settings;
    const { focusSections: f, settingTimes: t, ...was } = before.settings;
    expect(rest).toEqual(was);
    expect(await notInPlan('ruy')).toEqual([]); // the whole course has it
    expect((await notInPlan('qgd')).map((m) => m.unit.id)).toEqual(['qgd']); // but not the openings that are another choice
  }, 30000);

  it('counts every one of several quick taps', async () => {
    await setSetting('focusSections', []);
    await Promise.all(['kid', 'ruy', 'evans', 'ruy'].map(toggleFavorite));
    expect(await loadFavorites()).toEqual(['kid', 'evans']);
    await swapFavorites('kid', 'evans');
    await swapFavorites('kid', 'ruy'); // not one of them: nothing changes
    expect(await getSetting('focusSections')).toEqual(['evans', 'kid']);
  });

  it('asks about learning only what has lessons and is not in the plan', async () => {
    await addOpenings(['kid']);
    expect(await notInPlan('kid')).toEqual([]);
    expect((await notInPlan('ruy')).map((m) => [m.unit.id, m.count > 0])).toEqual([['ruy', true]]);
    expect((await notInPlan('italian')).map((m) => m.unit.id)).toEqual(['italian', 'italianblack']);
    expect(await notInPlan('najdorf')).toEqual([]); // nothing of ours goes there
  });
});

it('groups favorites by side, in the saved order', () => {
  const totals = { kid: { black: 3 }, evans: { white: 1 }, italian: { white: 2, black: 2 } };
  expect(bySide(['kid', 'bird', 'italian', 'evans'], { total: (id) => totals[id] }, GUIDES)).toEqual([
    { side: 'white', ids: ['italian', 'evans'] }, { side: 'black', ids: ['kid'] }, { side: null, ids: ['bird'] }]);
});

describe('what a new player is offered', () => {
  it('has a course for every option, and together every opening', () => {
    for (const o of options) { expect(section(o.section), o.id).toBeTruthy(); for (const id of o.openings) expect(unit(id), id).toBeTruthy(); }
    expect([...new Set(options.flatMap((o) => o.openings))].sort()).toEqual(PATH.map((u) => u.id).sort());
    // What is picked beforehand is the whole course.
    expect(STARTERS.flatMap((s) => s.options[0].openings).sort()).toEqual([...WHOLE_COURSE].sort());
  });
  it('keeps one card for each of them at hand, and saves no choice of its own', async () => {
    await addOpenings(STARTERS.flatMap((s) => s.options[0].openings));
    expect(await loadFavorites()).toEqual(['italian', 'ruy', 'kid']);
    expect(await getSetting('focusSections', null)).toBe(null);
    expect(keptAtHand(['kid', 'french'], unit)).toEqual(['kid', 'french']);
    expect(keptAtHand(['londonwhite', 'carokannblack', 'qgd', 'blackother'], unit)).toEqual(['londond5', 'carokann', 'qgd']);
    expect(suggested(['kid'])).toEqual(['italian', 'londond5', 'ruy', 'carokann', 'qgd']);
    expect((await allChapters()).some((c) => c.set === 'black')).toBe(true);
    expect((await allSrs()).length).toBeGreaterThan(100);
  });
});
