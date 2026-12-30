import { describe, it, expect } from 'vitest';
import { allSrs, applySynced, putSrs, wipeAll, writeSrs } from '../src/db.js';

const keys = async () => (await allSrs()).map((c) => c.key).sort();

describe('reading all drill cards', () => {
  it('shows every write at once, although one read is shared', async () => {
    await writeSrs([{ key: 'a', reps: 0 }, { key: 'b', reps: 0 }]);
    expect(await keys()).toEqual(['a', 'b']);
    await putSrs({ key: 'a', reps: 1 });
    expect((await allSrs()).find((c) => c.key === 'a').reps).toBe(1);
    const reading = allSrs(); // a read that overlaps a write
    await writeSrs([{ key: 'c' }], ['b']);
    await reading;
    expect(await keys()).toEqual(['a', 'c']);
    await applySynced({ srs: [{ key: 'd' }] }, []);
    expect(await keys()).toEqual(['d']);
    await wipeAll();
    expect(await keys()).toEqual([]);
  });

  it('gives each reader its own cards', async () => {
    await writeSrs([{ key: 'a', reps: 0 }]);
    (await allSrs())[0].reps = 9;
    expect((await allSrs())[0].reps).toBe(0);
  });
});
