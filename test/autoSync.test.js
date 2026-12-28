import { describe, it, expect } from 'vitest';
import { AutoSync } from '../src/autoSync.js';
import { setSetting, getSetting, putSrs, getSrs, putChapter } from '../src/db.js';
import { syncNow, GIST_FILE, GIST_DESCRIPTION } from '../src/sync.js';

const MIN = 60000;

async function device({ sync = async () => ({ changed: false }), busy = () => false } = {}) {
  await setSetting('githubToken', 't');
  const d = { time: 1e12, calls: 0, shown: 0 };
  d.auto = new AutoSync({ busy, now: () => d.time, online: () => true, onChanged: () => { d.shown++; }, sync: async () => { d.calls++; return sync(); } });
  return d;
}

describe('automatic device sync', () => {
  it('does nothing without a token, or when switched off', async () => {
    const d = await device();
    await setSetting('githubToken', '');
    await d.auto.tick();
    await setSetting('githubToken', 't');
    await setSetting('autoSync', false);
    await d.auto.tick();
    expect(d.calls).toBe(0);
  });

  it('syncs on opening, soon after a change, and otherwise every five minutes', async () => {
    const d = await device();
    await d.auto.tick();
    expect(d.calls).toBe(1);
    d.time += 2 * MIN; await d.auto.tick();
    expect(d.calls).toBe(1);
    await putSrs({ key: 'k', seen: true });
    await d.auto.tick();
    expect(d.calls).toBe(2);
    d.time += 5 * MIN; await d.auto.tick();
    expect(d.calls).toBe(3);
  });

  it('waits during a drill, but sends what is new when the app is put away', async () => {
    const d = await device({ busy: () => true });
    await putSrs({ key: 'k', seen: true });
    await d.auto.tick();
    expect(d.calls).toBe(0);
    await d.auto.tick({ leaving: true });
    await d.auto.tick({ leaving: true });
    expect(d.calls).toBe(1);
  });

  it('shows what came from another device, and waits longer after each failure', async () => {
    const a = await device({ sync: async () => ({ changed: true }) });
    await a.auto.tick();
    expect(a.shown).toBe(1);
    const b = await device({ sync: async () => { throw new Error('GitHub error 500'); } });
    await b.auto.tick();
    expect(await getSetting('syncError')).toBe('GitHub error 500');
    b.time += MIN; await b.auto.tick();
    expect(b.calls).toBe(1);
    b.time += MIN; await b.auto.tick();
    b.time += 3 * MIN; await b.auto.tick();
    expect(b.calls).toBe(2);
  });
});

describe('a sync in the background', () => {
  const file = (over) => ({ app: 'chess-study', version: 2, chapters: [], srs: [], games: [], settings: {}, ...over });
  function gitHub(gist, { status = 200, onRead = () => {} } = {}) {
    const calls = [];
    const fn = async (url, init = {}) => {
      const method = init.method || 'GET';
      calls.push(method);
      if (method === 'PATCH') gist = JSON.parse(JSON.parse(init.body).files[GIST_FILE].content);
      else await onRead();
      const body = url.endsWith('per_page=100') ? [{ id: 'G', description: GIST_DESCRIPTION, files: { [GIST_FILE]: {} } }] : { id: 'G', files: { [GIST_FILE]: { content: JSON.stringify(gist) } } };
      return { ok: status < 300, status, json: async () => body };
    };
    return { fn, calls, get gist() { return gist; } };
  }

  it('uploads nothing when both sides already agree', async () => {
    await putSrs({ key: 'k', seen: true, lastReview: 5, reps: 1 });
    await putSrs({ key: 'new', seen: false, due: 1 });
    const gh = gitHub(file());
    expect((await syncNow({ token: 't', fetchFn: gh.fn, bundles: [] })).changed).toBe(false);
    expect(gh.calls).toContain('PATCH');
    gh.calls.length = 0;
    await putSrs({ key: 'new', seen: false, due: 2 }); // each device dates its new cards
    expect((await syncNow({ token: 't', fetchFn: gh.fn, bundles: [] })).changed).toBe(false);
    expect(gh.calls).toEqual(['GET']);
  });

  it('keeps an answer given while it was merging', async () => {
    await putSrs({ key: 'k', seen: true, lastReview: 5, reps: 1 });
    const gh = gitHub(file({ srs: [{ key: 'other', seen: true, lastReview: 7, reps: 3 }] }));
    let answer = null;
    const onProgress = (m) => { if (m === 'Merging…') answer = new Promise((done) => { setTimeout(() => done(putSrs({ key: 'k', seen: true, lastReview: 9, reps: 2 }))); }); };
    await syncNow({ token: 't', fetchFn: gh.fn, bundles: [], onProgress });
    await answer; // it may be saved just after the sync
    expect((await getSrs('k')).reps).toBe(2);
    expect((await getSrs('other')).reps).toBe(3);
  });

  it('does not start a second sync file when GitHub has a bad moment', async () => {
    await putChapter({ id: 'u-white-a', set: 'white', name: 'A', pgn: '1. e4 *', updated: 1 });
    await setSetting('gistId', 'G');
    const gh = gitHub(file(), { status: 502 });
    await expect(syncNow({ token: 't', fetchFn: gh.fn, bundles: [] })).rejects.toThrow('502');
    expect(gh.calls).toEqual(['GET']);
    expect(await getSetting('gistId')).toBe('G');
  });
});
