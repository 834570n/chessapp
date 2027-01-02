// Whose openings and plan the app teaches: the player's own choice, and never at the cost of saved progress.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { BUNDLES, importPgnText, seedIfNeeded, loadBundleHashes } from '../src/repertoire.js';
import { allChapters, allSrs, applySynced, deleteChapter, exportBackup, getChapter, getSetting, putChapter, setSetting, wipeAll, SYNCED_SETTINGS } from '../src/db.js';
import { cardMoves, grade, syncSrsFromChapters } from '../src/srs.js';
import { PATH, loadPath, updatePath } from '../src/path.js';
import { isLearned, loadLines, prepareLine } from '../src/course.js';
import { planLine, stageLines } from '../src/plan.js';
import { IMPORTED, PLANS, planFor } from '../src/plans.js';
import { addOpenings, loadFocus, loadTraining, mergeTraining, needsChoice, startTraining, takeWholeCourse } from '../src/training.js';
import { importBackup, mergeData, syncPayload } from '../src/sync.js';

const read = (f) => readFileSync(`public/${f}`, 'utf8');
globalThis.fetch = async (f) => ({ ok: true, text: async () => read(f), json: async () => JSON.parse(read(f)) });
const bundles = await loadBundleHashes();
const copy = (x) => JSON.parse(JSON.stringify(x));
const EVANS = 'b-white-evans-gambit';
const LATVIAN = 'b-white-latvian-gambit';
const MY_GAME = 'b-plans-my-game-jobava-london-annotated';

// What the app does when it opens.
async function open() { await startTraining(); if (await seedIfNeeded()) await syncSrsFromChapters(); }

// A device as the app left it before there was a choice, with progress, an edited and a deleted chapter.
async function oldDevice() {
  await wipeAll();
  for (const { file, set } of BUNDLES.filter((b) => !/choices/.test(b.file))) await importPgnText(read(file), set, { prefix: 'b', updated: 1 });
  await setSetting('bundleVersion', bundles.at(-1).version);
  await syncSrsFromChapters();
  for (const c of (await allSrs()).filter((x) => x.ply < 5)) await grade(c, 'good');
  const ch = await getChapter(EVANS);
  await putChapter({ ...ch, pgn: ch.pgn.replace(/\*\s*$/, '{ my note } *\n'), updated: Date.now() });
  await deleteChapter(LATVIAN);
  await importPgnText('[Event "My Scotch ideas"]\n\n1. e4 e5 2. Nf3 Nc6 3. d4 *\n', 'white');
  await updatePath('italian', {});
  await updatePath('kid', { paused: true });
  await syncSrsFromChapters();
  return copy(await exportBackup());
}
const fresh = async (...openings) => { await wipeAll(); await open(); if (openings.length) await addOpenings(openings); };
const sorted = (list, key) => [...list].sort((a, b) => (a[key] < b[key] ? -1 : 1));
// `back`: built-in chapters that a backup brings back although they were deleted, as it always has.
async function expectAllOf(before, back = []) {
  const after = copy(await exportBackup());
  for (const id of back) expect(after.chapters.some((c) => c.id === id)).toBe(true);
  after.chapters = after.chapters.filter((c) => !back.includes(c.id));
  const texts = (d) => sorted(d.chapters, 'id').map((c) => [c.id, c.name, c.pgn]);
  expect(texts(after)).toEqual(texts(before));
  const cards = (d) => sorted(d.srs, 'key').map((c) => [c.key, c.uci, c.seen, c.reps, c.interval, c.ease, c.lapses, c.seen && c.due]);
  const had = new Set(before.srs.map((c) => c.key));
  if (back.length) after.srs = after.srs.filter((c) => had.has(c.key));
  expect(cards(after)).toEqual(cards(before));
  expect((await loadTraining()).chosen).toBe(false);
  expect(after.settings.openingPath).toEqual(before.settings.openingPath);
  expect(after.settings.reviewLog || {}).toEqual(before.settings.reviewLog || {});
}

describe('someone who has been learning already', () => {
  it('keeps every chapter, card and setting exactly, and the plan they had', async () => {
    const before = await oldDevice();
    await open(); await open();
    const { exportedAt: a, ...after } = copy(await exportBackup());
    const { exportedAt: b, ...was } = before;
    expect(after.settings.training).toEqual({ plan: 'italian-kid' });
    delete after.settings.training;
    expect(after).toEqual(was);
    const { lines, training } = await loadLines();
    expect(training.stages).toEqual([IMPORTED, ...PLANS['italian-kid'].stages]); // their own plan; nothing was brought along
    expect(stageLines(lines, training.stages).map((s) => s.stage.id)).toEqual(['basics', 'italian', 'traps', 'black', 'white', 'common', 'punish', 'deeper']);
    expect(await loadFocus()).toEqual(['friedliver', 'evans', 'dubov', 'kid']);
    expect(await needsChoice()).toBe(false);
    await addOpenings(['kid']); // has them all: nothing to add
    expect(await getSetting('training')).toEqual({ plan: 'italian-kid' });
  });

  it('gets everything back from a backup on a new device, before or after choosing there', async () => {
    const before = await oldDevice();
    for (const chosen of [[], ['french', 'london']]) {
      await fresh(...chosen);
      await importBackup(before, { bundles });
      await seedIfNeeded();
      await syncSrsFromChapters();
      await expectAllOf(before, [LATVIAN]);
    }
  });

  it('gets everything back through device sync, and the older device loses nothing', async () => {
    const before = await oldDevice();
    await fresh('french', 'kid');
    const here = copy(await exportBackup());
    const synced = async () => { await seedIfNeeded(); await syncSrsFromChapters(); await expectAllOf(before); };
    const keys = [...SYNCED_SETTINGS, 'tombstones', 'settingTimes'];
    await applySynced(syncPayload(mergeData(here, before, { bundles })), keys);
    await synced();
    // The other way round, on the older device, updated or not.
    await wipeAll();
    await applySynced(before, Object.keys(before.settings));
    await open();
    await applySynced(syncPayload(mergeData(copy(await exportBackup()), here, { bundles })), keys);
    await synced();
  });
});

describe('a new player', () => {
  it('starts with nothing chosen and no repertoire', async () => {
    await fresh();
    expect(await needsChoice()).toBe(true);
    expect(await allSrs()).toEqual([]);
    expect(new Set((await allChapters()).map((c) => c.set))).toEqual(new Set(['fundamentals', 'library']));
    expect((await loadPath()).state).toEqual({});
    await open(); // closing the app before choosing changes nothing
    expect(await needsChoice()).toBe(true);
    expect(await getSetting('openingPath')).toBe(null);
  });

  it('gets the openings they pick, and a plan of those only', async () => {
    await fresh('kid', 'french');
    const { units, state, lines, training } = await loadLines();
    expect(training.openings).toEqual(['kid', 'french']);
    for (const [id, u] of units) expect(u.chapterIds.length > 0, id).toBe(['kid', 'french'].includes(id));
    expect(Object.keys(state)).toEqual(['kid']);
    const stages = stageLines(lines, training.stages);
    const planned = stages.flatMap((s) => s.lines);
    expect(planned.length).toBe(lines.get('kid').length + lines.get('french').length);
    expect(stages[0].lines.map((l) => l.unit)).toEqual(['kid', 'french']);
    expect(planLine(lines, state, training.stages).unit).toBe('kid');
    expect(await loadFocus()).toEqual(['kid', 'french']);
    expect((await allChapters()).some((c) => c.id === MY_GAME)).toBe(false);
  });

  it('has a full plan and lessons for every single opening', async () => {
    for (const u of PATH) {
      await fresh(u.id);
      const { lines, state, training } = await loadLines();
      const stages = stageLines(lines, planFor([u.id]));
      expect(stages.flatMap((s) => s.lines).length, u.id).toBe(lines.get(u.id).length);
      const next = planLine(lines, state, training.stages);
      expect(next.unit, u.id).toBe(u.id);
      expect((await prepareLine(next)).own.every((o) => o.card), u.id).toBe(true);
    }
  }, 60000);

  it('adds an opening later without touching what is learned, edited or deleted', async () => {
    await fresh('french');
    const [first, second] = (await allChapters()).filter((c) => c.set === 'white');
    for (const c of (await allSrs()).filter((x) => x.chapterIds.includes(first.id)).slice(0, 5)) await grade(c, 'good');
    await putChapter({ ...first, pgn: first.pgn.replace(/\*\s*$/, '{ mine } *\n') });
    await deleteChapter(second.id);
    const learned = (await allSrs()).filter((c) => c.seen);
    await addOpenings(['ruy']);
    expect((await loadTraining()).openings).toEqual(['french', 'ruy']);
    expect((await getChapter(first.id)).pgn).toContain('{ mine }');
    expect(await getChapter(second.id)).toBeUndefined();
    const now = new Map((await allSrs()).map((c) => [c.key, c]));
    for (const c of learned) expect(now.get(c.key)).toMatchObject({ seen: c.seen, reps: c.reps, due: c.due });
    expect((await loadPath()).units.get('ruy').cards.length).toBeGreaterThan(10);
  });

  it('can take the whole course', async () => {
    await fresh();
    await takeWholeCourse();
    const { lines, state, training } = await loadLines();
    expect(training.chosen).toBe(false);
    expect((await loadPath()).units.get('scotch').cards.length).toBeGreaterThan(10);
    expect(planLine(lines, state, training.stages).unit).toBe('italian');
    expect([...lines.values()].flat().some(isLearned)).toBe(false);
    expect(await getChapter(MY_GAME)).toBeUndefined(); // someone's own game stays theirs
  });

  it('is brought up to date when device sync adds an opening in an older text', async () => {
    await fresh('french');
    const old = Object.keys(bundles[1].chapters).find((id) => id.startsWith('b-black-') && bundles.at(-1).chapters[id] && bundles.at(-1).chapters[id] !== bundles[1].chapters[id]);
    const text = readFileSync('test/fixtures/bundle-v2/repertoire_black.pgn', 'utf8');
    await importPgnText(text, 'black', { prefix: 'b' });
    const stale = (await getChapter(old)).pgn;
    await setSetting('training', { plan: 'italian-kid' });
    await seedIfNeeded();
    expect((await getChapter(old)).pgn).not.toBe(stale);
    expect(await seedIfNeeded()).toBe(false);
  });
});

describe('the openings that are another choice', () => {
  const OPTIONAL = PATH.filter((u) => u.optional).map((u) => u.id);
  const own = (list) => list.filter((c) => c.set === 'white' || c.set === 'black');

  it('change nothing for someone on the whole course until they add one', async () => {
    await fresh();
    await takeWholeCourse();
    let { units, lines, training } = await loadLines();
    for (const id of OPTIONAL) {
      expect(units.get(id).chapterIds, id).toEqual([]);
      expect(training.openings, id).not.toContain(id);
      expect(lines.get(id).length, id).toBeGreaterThan(25); // to look at, and whole
      expect(lines.get(id).every((l) => l.own.every((o) => !o.card) && l.own.at(-1).at === l.sans.length - 1), id).toBe(true);
    }
    expect(stageLines(lines, training.stages).flatMap((s) => s.lines).some((l) => OPTIONAL.includes(l.unit))).toBe(false);
    const [chapters, cards] = [own(await allChapters()), new Map((await allSrs()).map((c) => [c.key, c]))];

    await addOpenings(['carokannblack']);
    expect(await getSetting('training')).toEqual({ plan: 'italian-kid', openings: ['carokannblack'] });
    ({ units, lines, training } = await loadLines());
    expect(units.get('carokannblack').chapterIds.length).toBeGreaterThan(5);
    expect(units.get('qgd').chapterIds).toEqual([]);
    const stages = stageLines(lines, training.stages);
    expect(stages[0].stage.id).toBe('added');
    expect(new Set(stages[0].lines.map((l) => l.unit))).toEqual(new Set(['carokannblack']));
    expect(stages.flatMap((s) => s.lines).filter((l) => l.unit === 'carokannblack').length).toBe(lines.get('carokannblack').length);
    // What they had is all still there, and nothing of it is a new position to learn.
    const after = new Map((await allChapters()).map((c) => [c.id, c]));
    for (const c of chapters) expect(after.get(c.id).pgn).toBe(c.pgn);
    const now = new Map((await allSrs()).map((c) => [c.key, c]));
    for (const [key, c] of cards) expect(now.get(key), key).toMatchObject({ seen: c.seen, due: c.due });
    expect(await seedIfNeeded()).toBe(false);
  }, 30000);

  it('can be a whole repertoire', async () => {
    await fresh('londonwhite', 'carokannblack', 'qgd', 'blackother');
    const { lines, training, state } = await loadLines();
    expect(planLine(lines, state, training.stages).unit).toBe('londonwhite');
    for (const id of OPTIONAL) expect(lines.get(id).every((l) => l.own.every((o) => o.card)), id).toBe(true);
    expect(lines.get('italian').length).toBeGreaterThan(20); // still on offer
  }, 30000);

  it('teach the same moves as their chapters, and all of them', async () => {
    await fresh(...OPTIONAL);
    const { lines } = await loadLines();
    const taught = new Set(OPTIONAL.flatMap((id) => lines.get(id)).flatMap((l) => l.own.map((o) => o.key.slice(8) + o.card.key)));
    for (const c of await allSrs()) for (const m of cardMoves(c)) expect(taught.has(m.uci + c.key), `${c.chapterName}: ${c.line.map((x) => x.san).join(' ')} ${m.san}`).toBe(true);
  }, 30000);

  it('stay added when two devices meet', () => {
    const whole = (...openings) => ({ plan: 'italian-kid', ...(openings.length ? { openings } : {}) });
    expect(mergeTraining(whole('qgd'), whole('londonwhite'))).toEqual(whole('londonwhite', 'qgd'));
    expect(mergeTraining(whole(), { plan: 'chosen', openings: ['kid', 'carokannblack'] })).toEqual(whole('carokannblack'));
    expect(mergeTraining(whole(), whole())).toEqual(whole());
  });
});

describe('merging the choices of two devices', () => {
  const chosen = (...openings) => ({ plan: 'chosen', openings });
  it('adds openings up, and the whole course wins', () => {
    expect(mergeTraining(chosen('french', 'italian'), chosen('kid'))).toEqual(chosen('italian', 'kid', 'french'));
    expect(mergeTraining(chosen('french'), { plan: 'italian-kid' })).toEqual({ plan: 'italian-kid' });
    expect(mergeTraining({}, chosen('french'))).toEqual({ plan: 'italian-kid' });
    expect(mergeTraining(null, chosen())).toEqual(chosen());
  });
  it('knows a copy of the app from before there was a choice by its progress', () => {
    const side = (srs, training) => ({ chapters: [], srs, games: [], settings: training ? { training } : {} });
    const m = (a, b) => mergeData(a, b, { bundles }).settings.training;
    expect(m(side([], chosen('french')), side([{ key: 'x', seen: true }]))).toEqual({ plan: 'italian-kid' });
    expect(m(side([]), side([], chosen('french')))).toEqual(chosen('french'));
    expect(m(side([]), side([]))).toBe(undefined);
  });
});
