import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { seedIfNeeded, importPgnText, chapterKind } from '../src/repertoire.js';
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
    expect(await getSetting('bundleVersion')).toBe(2);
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
