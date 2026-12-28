// Saved progress has to survive a new device, an old backup file and extra practice.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { seedIfNeeded, loadBundleHashes, BUNDLE_VERSION } from '../src/repertoire.js';
import {
  allSrs, putSrs, getSrs, getChapter, putChapter, deleteChapter, getSetting, setSetting, exportBackup, wipeAll,
} from '../src/db.js';
import { syncSrsFromChapters, grade } from '../src/srs.js';
import { loadPath, updatePath } from '../src/path.js';
import { mergeData, mergePaths, importBackup } from '../src/sync.js';

const fetchText = async (file) => readFileSync(`public/${file}`, 'utf8');
const bundles = await loadBundleHashes({ fetchText });
const EVANS = 'b-white-evans-gambit';
const copy = (x) => JSON.parse(JSON.stringify(x));

async function newDevice() {
  await wipeAll();
  await seedIfNeeded(false, { fetchText });
  await syncSrsFromChapters();
  await loadPath();
}

// A device with a learning path, a finished lesson, a reviewed card, an edited and a deleted chapter.
async function usedDevice() {
  await newDevice();
  await updatePath('italian', { stage: 3 });
  await updatePath('kid', { stage: 2 });
  await setSetting('lessonsDone', { centre: 5 });
  const e4 = (await allSrs()).find((c) => c.san === 'e4');
  await grade(e4, 'good');
  const ch = await getChapter(EVANS);
  await putChapter({ ...ch, pgn: ch.pgn.replace(/\*\s*$/, '{ my note } *\n'), updated: Date.now() });
  await deleteChapter('b-white-two-knights-4-d3');
  return { data: copy(await exportBackup()), e4: e4.key };
}

describe('the first sync of a new device', () => {
  it('takes over the progress of the other device', async () => {
    const { data, e4 } = await usedDevice();
    await newDevice();
    const m = mergeData(await exportBackup(), data, { bundles });
    expect(m.settings.openingPath).toMatchObject({ italian: { stage: 3 }, kid: { stage: 2 } });
    expect(m.settings.lessonsDone).toEqual({ centre: 5 });
    expect(m.srs.find((c) => c.key === e4)).toMatchObject({ seen: true, reps: 1 });
    expect(m.chapters.find((c) => c.id === EVANS).pgn).toContain('my note');
    expect(m.chapters.some((c) => c.id === 'b-white-two-knights-4-d3')).toBe(false);
  });

  it('also on devices that dated their bundled chapters and their default path', async () => {
    const { data } = await usedDevice();
    for (const u of Object.values(data.settings.openingPath)) delete u.at;
    await newDevice();
    const here = copy(await exportBackup());
    for (const c of here.chapters) c.updated = Date.now() + 1000;
    here.settings.settingTimes = { openingPath: Date.now() + 1000 };
    const m = mergeData(here, data, { bundles });
    expect(m.settings.openingPath.italian.stage).toBe(3);
    expect(m.chapters.find((c) => c.id === EVANS).pgn).toContain('my note');
  });
});

describe('merging bundled chapters', () => {
  const side = (...chapters) => ({ app: 'chess-study', chapters, srs: [], games: [], settings: {} });

  it('prefers the newer bundled text, whatever the dates say', async () => {
    const id = Object.keys(bundles.at(-1).chapters).find((x) => bundles.at(-2).chapters[x]);
    await newDevice();
    const now = await getChapter(id);
    const fake = [...bundles.slice(0, -1).map((b) => ({ ...b, chapters: { ...b.chapters } })), bundles.at(-1)];
    const { textHash } = await import('../src/repertoire.js');
    fake.at(-2).chapters[id] = textHash('old text');
    const m = mergeData(side(now), side({ ...now, pgn: 'old text', updated: Date.now() + 9e9 }), { bundles: fake });
    expect(m.chapters[0].pgn).toBe(now.pgn);
  });

  it('does not bring back an edit that is already kept as a copy', async () => {
    await newDevice();
    const now = await getChapter(EVANS);
    const mine = { ...now, id: `u-${EVANS.slice(2)}`, pgn: 'my version' };
    const m = mergeData(side(now, mine), side({ ...now, pgn: 'my version', updated: Date.now() }), { bundles });
    expect(m.chapters.find((c) => c.id === EVANS).pgn).toBe(now.pgn);
  });
});

describe('mergePaths', () => {
  it('keeps the last change to each opening', () => {
    expect(mergePaths({ a: { stage: 1, at: 9 }, b: { stage: 2 } }, { a: { stage: 3, at: 5 }, c: { stage: 1, paused: true, at: 1 } }))
      .toEqual({ a: { stage: 1, at: 9 }, b: { stage: 2 }, c: { stage: 1, paused: true, at: 1 } });
  });
});

describe('importing a backup', () => {
  it('keeps newer drill progress and settings, and adds what is missing', async () => {
    const { data, e4 } = await usedDevice();
    const card = await getSrs(e4);
    await putSrs({ ...card, reps: 9, lastReview: Date.now() + 5000 });
    await setSetting('lessonsDone', { develop: 7 });
    data.settings.engineKind = 'full';
    data.settings.bundleVersion = 1;
    data.srs.push({ key: 'only in the file', seen: true, reps: 2, lastReview: 1 });
    await importBackup(data, { bundles });
    expect((await getSrs(e4)).reps).toBe(9);
    expect(await getSrs('only in the file')).toBeTruthy();
    expect(await getSetting('lessonsDone')).toEqual({ centre: 5, develop: 7 });
    expect(await getSetting('engineKind')).toBe('full');
    expect(await getSetting('bundleVersion')).toBe(BUNDLE_VERSION);
  });

  it('restores everything on an empty device, and chapters deleted since', async () => {
    const { data, e4 } = await usedDevice();
    await newDevice();
    await deleteChapter(EVANS);
    await importBackup(data, { bundles });
    expect((await getChapter(EVANS)).pgn).toContain('my note');
    expect((await getSrs(e4)).seen).toBe(true);
    expect((await loadPath()).state.kid.stage).toBe(2);
  });

  it('takes no tokens or sync settings from the file', async () => {
    const { data } = await usedDevice();
    await newDevice();
    Object.assign(data.settings, { githubToken: 'ghp_theirs', lichessToken: 'lip_theirs', gistId: 'theirs', autoSync: true });
    await importBackup(data, { bundles });
    for (const key of ['githubToken', 'lichessToken', 'gistId', 'autoSync']) expect(await getSetting(key)).toBe(null);
  });

  it('refuses other files', async () => {
    await expect(importBackup({ app: 'other' }, { bundles })).rejects.toThrow(/backup/);
  });
});

describe('practising before a position is due', () => {
  it('leaves a right answer’s schedule alone, but a miss counts', async () => {
    await newDevice();
    let c = await grade((await allSrs())[0], 'good');
    const due = c.due;
    for (let i = 0; i < 4; i++) c = await grade(c, 'good');
    expect(c).toMatchObject({ interval: 1, reps: 1, due });
    c = await grade(c, 'again');
    expect(c.lapses).toBe(1);
    c = await grade(c, 'good'); // the repeat later in the session
    expect(c).toMatchObject({ interval: 1, reps: 1 });
  });
});
