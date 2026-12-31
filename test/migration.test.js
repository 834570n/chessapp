import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { seedIfNeeded, importPgnText, chapterKind, BUNDLE_VERSION } from '../src/repertoire.js';
import { allChapters, getSetting, setSetting, putChapter, getChapter, allSrs } from '../src/db.js';
import { syncSrsFromChapters, grade } from '../src/srs.js';

// The app fetches bundled files relative to the page; tests read them from disk.
const fromDisk = async (file) => readFileSync(`public/${file}`, 'utf8');
const V1 = { white: 'repertoire_white', black: 'repertoire_black', plans: 'plans' };

async function installV1() {
  for (const [set, f] of Object.entries(V1)) await importPgnText(readFileSync(`test/fixtures/bundle-v1/${f}.pgn`, 'utf8'), set, { prefix: 'b' });
  await setSetting('bundleVersion', 1);
  await syncSrsFromChapters();
}

describe('upgrading the bundle from version 1 to 2', () => {
  it('replaces untouched version 1 chapters with the reorganized ones', async () => {
    await installV1();
    await seedIfNeeded(false, { fetchText: fromDisk });
    const names = (await allChapters()).map((c) => c.name);
    expect(names).not.toContain('W1 Evans Gambit');
    expect(names).not.toContain("B4 White's other 2nd moves");
    expect(names).toContain('Evans Gambit');
    expect(names).toContain('KID: Sämisch (5.f3)');
    expect(names).toContain('Sicilian: Najdorf');
    expect(await getSetting('bundleVersion')).toBe(BUNDLE_VERSION);
  });

  it('keeps an edited version 1 chapter as the player\'s own copy', async () => {
    await installV1();
    const w1 = await getChapter('b-white-w1-evans-gambit');
    await putChapter({ ...w1, pgn: w1.pgn.replace('*', '{ my note } *') });
    await seedIfNeeded(false, { fetchText: fromDisk });
    const mine = (await allChapters()).find((c) => c.name === 'W1 Evans Gambit (my edits)');
    expect(mine).toBeTruthy();
    expect(mine.id.startsWith('u-')).toBe(true);
    expect(mine.pgn).toContain('my note');
    expect(await getChapter('b-white-w1-evans-gambit')).toBeUndefined();
  });

  it('changes nothing when the browser hands back an old copy of a bundled file', async () => {
    await installV1();
    const stale = async (file) => (file === 'data/repertoire_white.pgn'
      ? readFileSync('test/fixtures/bundle-v1/repertoire_white.pgn', 'utf8')
      : fromDisk(file));
    await expect(seedIfNeeded(false, { fetchText: stale })).rejects.toThrow(/outdated/i);
    expect(await getSetting('bundleVersion')).toBe(1);
    const names = (await allChapters()).map((c) => c.name);
    expect(names).toContain('W1 Evans Gambit');
    expect(names).not.toContain('Evans Gambit');
    // The next launch, with fresh files, finishes the upgrade.
    await seedIfNeeded(false, { fetchText: fromDisk });
    const after = (await allChapters()).map((c) => c.name);
    expect(after).toContain('Evans Gambit');
    expect(after).not.toContain('W1 Evans Gambit');
  });

  it('leaves the player\'s own chapters alone', async () => {
    await installV1();
    await importPgnText('[Event "My Scotch ideas"]\n\n1. e4 e5 2. Nf3 Nc6 3. d4 *\n', 'white');
    await seedIfNeeded(false, { fetchText: fromDisk });
    expect((await allChapters()).some((c) => c.name === 'My Scotch ideas')).toBe(true);
  });

  it('keeps drill progress, which is stored per position', async () => {
    await installV1();
    const e4 = (await allSrs()).find((c) => c.san === 'e4' && c.color === 'white');
    const graded = await grade(e4, 'easy');
    await seedIfNeeded(false, { fetchText: fromDisk });
    await syncSrsFromChapters();
    const after = (await allSrs()).find((c) => c.key === e4.key);
    expect(after.due).toBe(graded.due);
    expect(after.reps).toBe(1);
  });

  it('takes moves the lessons no longer teach out of the chapters that lessons made (version 12)', async () => {
    await seedIfNeeded(false, { fetchText: fromDisk });
    const pgn = (name) => `[Event "${name}"]\n[Orientation "black"]\n\n1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. f3 O-O 6. Be3 e5 7. d5 Nh5 *\n`;
    const chapter = (id, name) => ({ id, set: 'black', name, orientation: 'black', kind: 'repertoire', order: 99, headers: {}, pgn: pgn(name) });
    await putChapter(chapter('u-black-guide-kid', "Guide: King's Indian"));
    await putChapter(chapter('u-black-my-own', 'My own'));
    await setSetting('bundleVersion', 11);
    await seedIfNeeded(false, { fetchText: fromDisk });
    expect((await getChapter('u-black-guide-kid')).pgn).toMatch(/6\. Be3 \*/);
    expect((await getChapter('u-black-my-own')).pgn).toContain('Nh5');
  });

  it('installs version 2 directly on a new device', async () => {
    await seedIfNeeded(false, { fetchText: fromDisk });
    const chapters = await allChapters();
    expect(chapters.filter((c) => c.set === 'fundamentals')).toHaveLength(18);
    expect(chapters.filter((c) => c.set === 'black' && /^KID/.test(c.name)).length).toBeGreaterThanOrEqual(7);
  });

  it('does not put fundamentals or plans into the drill', async () => {
    await seedIfNeeded(false, { fetchText: fromDisk });
    await syncSrsFromChapters();
    const chapterIds = new Set((await allSrs()).flatMap((c) => c.chapterIds));
    const kinds = new Set((await allChapters()).filter((c) => chapterIds.has(c.id)).map((c) => c.kind));
    expect([...kinds]).toEqual(['repertoire']);
  });

  it('knows the kind of each set\'s chapters', () => {
    expect(chapterKind('fundamentals', 'Sicilian: Najdorf')).toBe('fundamental');
    expect(chapterKind('plans', 'My game: Jobava London (annotated)')).toBe('game');
    expect(chapterKind('plans', 'KID plan vs Torre')).toBe('plan');
  });
});

// Version 2 files as released (commit 913c9cf).
const fromGit = (file) => readFileSync(`test/fixtures/bundle-v2/${file.replace('data/', '')}`, 'utf8');
async function installV2() {
  for (const [f, set] of [['repertoire_white', 'white'], ['repertoire_black', 'black'], ['plans', 'plans'], ['fundamentals', 'fundamentals'], ['gm_starter', 'library']]) {
    await importPgnText(fromGit(`data/${f}.pgn`), set, { prefix: 'b' });
  }
  await setSetting('bundleVersion', 2);
  await syncSrsFromChapters();
}
const JOBAVA = 'b-black-vs-jobava-london-nc3-and-bf4';
const EVANS = 'b-white-evans-gambit';
const KASPAROV = 'b-lib-kasparov-garry-anand-viswanathan-1995-tal-memorial-3'; // the same in every version so far

describe('upgrading the bundle from version 2', () => {
  it('updates untouched chapters, renames the Italian plan and adds the King\'s Indian games', async () => {
    await installV2();
    await seedIfNeeded(false, { fetchText: fromDisk });
    const all = await allChapters();
    expect((await getChapter(JOBAVA)).pgn.replace(/\s+/g, ' ')).toContain('7. Ne5 Nc6');
    const names = all.map((c) => c.name);
    expect(names).toContain('Italian plan (White): bishop to c2, Nbd2-f1-g3, then d4');
    expect(names).not.toContain('Italian plan (White): bishop retreat, a4, Nbd2-f1-g3');
    expect(names.filter((n) => /my edits/.test(n))).toEqual([]);
    expect(all.filter((c) => c.set === 'library' && /King's Indian/.test(c.pgn)).length).toBeGreaterThanOrEqual(15);
    expect(await getSetting('bundleVersion')).toBe(BUNDLE_VERSION);
  });

  it('leaves an edited chapter alone when the new bundle did not change it', async () => {
    await installV2();
    const ch = await getChapter(KASPAROV);
    await putChapter({ ...ch, pgn: ch.pgn.replace(/1-0\s*$/, '{ my own note } 1-0') });
    await seedIfNeeded(false, { fetchText: fromDisk });
    expect((await getChapter(KASPAROV)).pgn).toContain('my own note');
    expect((await allChapters()).some((c) => /Kasparov.*\(my edits\)/.test(c.name))).toBe(false);
  });

  it('keeps an edited chapter as a copy when the new bundle changed it', async () => {
    await installV2();
    const j = await getChapter(JOBAVA);
    await putChapter({ ...j, pgn: j.pgn.replace(/\*\s*$/, '{ my Jobava note } *') });
    await seedIfNeeded(false, { fetchText: fromDisk });
    expect((await getChapter(JOBAVA)).pgn.replace(/\s+/g, ' ')).toContain('7. Ne5 Nc6');
    const mine = (await allChapters()).find((c) => c.name === 'vs Jobava London (Nc3 and Bf4) (my edits)');
    expect(mine.pgn).toContain('my Jobava note');
  });

  it('changes nothing when an old copy of a file arrives', async () => {
    await installV2();
    const stale = async (file) => (file === 'data/plans.pgn' ? fromGit(file) : fromDisk(file));
    await expect(seedIfNeeded(false, { fetchText: stale })).rejects.toThrow(/outdated/i);
    expect(await getSetting('bundleVersion')).toBe(2);
    expect((await getChapter(JOBAVA)).pgn).toContain('Nfd7');
  });

  it('Reload bundled files restores the bundled text and keeps edits as a copy', async () => {
    await seedIfNeeded(false, { fetchText: fromDisk });
    const evans = await getChapter(EVANS);
    await putChapter({ ...evans, pgn: evans.pgn.replace(/\*\s*$/, '{ mine } *') });
    await seedIfNeeded(true, { fetchText: fromDisk });
    expect((await getChapter(EVANS)).pgn).not.toContain('{ mine }');
    expect((await allChapters()).find((c) => c.name === 'Evans Gambit (my edits)').pgn).toContain('{ mine }');
  });
});

describe('upgrading after device sync already brought the new chapters', () => {
  it('does not mistake the new bundled text for an edit', async () => {
    await installV2();
    // Another, updated device synced the new Jobava chapter over.
    const current = (await import('node:fs')).readFileSync('public/data/repertoire_black.pgn', 'utf8');
    const { bundleEntries } = await import('../src/repertoire.js');
    const fresh = bundleEntries(current, 'black').find((e) => e.id === JOBAVA);
    await putChapter({ ...(await getChapter(JOBAVA)), pgn: fresh.pgn });
    await seedIfNeeded(false, { fetchText: fromDisk });
    expect((await allChapters()).some((c) => /my edits/.test(c.name))).toBe(false);
  });
});
