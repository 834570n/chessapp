import { describe, it, expect } from 'vitest';
import { putChapter, putGame, getSetting, setSetting, deleteChapter, exportBackup, allChapters, allSrs, putSrs } from '../src/db.js';
import { compareMoves, moverScore, dataSource, localExplorer } from '../src/explorer.js';
import { bandsForChessCom, levelText } from '../src/explorerPanel.js';
import { buildPositionIndex, alsoIn } from '../src/positionIndex.js';
import { mergeData, syncNow, syncPayload, GIST_FILE, GIST_DESCRIPTION } from '../src/sync.js';
import { lichessGame, syncLichess } from '../src/lichess.js';
import { START_FEN, parseGame, mainline } from '../src/pgn.js';

const mv = (uci, san, white, draws, black, total) => ({ uci, san, white, draws, black, total: white + draws + black, share: (white + draws + black) / total });

describe('masters vs club', () => {
  // After 1.e4 e5 2.Nf3, Black to move.
  const masters = { total: 1000, moves: [mv('b8c6', 'Nc6', 300, 400, 200, 1000), mv('g8f6', 'Nf6', 30, 50, 20, 1000)] };
  const club = { total: 10000, moves: [mv('b8c6', 'Nc6', 2500, 500, 2000, 10000), mv('d7d6', 'd6', 1500, 200, 800, 10000), mv('f7f6', 'f6', 600, 50, 250, 1000 * 10)] };

  it('sorts by what club players play and tags the differences', () => {
    const rows = compareMoves(masters, club, false);
    expect(rows.map((r) => r.san)).toEqual(['Nc6', 'd6', 'f6', 'Nf6']);
    expect(rows.find((r) => r.san === 'd6').tag).toBe('club'); // 25% club, never by masters
    expect(rows.find((r) => r.san === 'Nf6').tag).toBe('masters'); // 10% of master games, no club games
  });

  it("tags masters' moves club players rarely find", () => {
    const m = { total: 100, moves: [mv('g8f6', 'Nf6', 3, 5, 2, 100), mv('b8c6', 'Nc6', 30, 40, 20, 100)] };
    const c = { total: 1000, moves: [mv('b8c6', 'Nc6', 400, 100, 400, 1000), mv('g8f6', 'Nf6', 10, 2, 8, 1000)] };
    expect(compareMoves(m, c, false).find((r) => r.san === 'Nf6').tag).toBe('masters');
  });

  it('flags popular club moves that score badly for the mover', () => {
    const rows = compareMoves(masters, club, false);
    // f6: Black scores (250 + 25) / 900 = 31%
    expect(rows.find((r) => r.san === 'f6').trap).toBe(true);
    expect(rows.find((r) => r.san === 'Nc6').trap).toBe(false);
    expect(moverScore(club.moves[2], false)).toBeCloseTo(275 / 900);
  });

  it('works with masters only (no token)', () => {
    const rows = compareMoves(masters, null, false);
    expect(rows.map((r) => r.san)).toEqual(['Nc6', 'Nf6']);
    expect(rows.every((r) => r.tag === null && !r.trap)).toBe(true);
  });

  it('uses the club database for shares and gaps in compare mode', () => {
    expect(dataSource('compare', 'tok')).toBe('lichess');
    expect(dataSource('compare', '')).toBe('masters');
    expect(dataSource('library', '')).toBe('library');
  });

  it('turns a Chess.com rating into Lichess rating bands', () => {
    expect(bandsForChessCom(900)).toEqual([1000, 1200, 1400]);
    expect(bandsForChessCom(400)).toEqual([0, 1000]);
    expect(bandsForChessCom(2400)).toEqual([2200, 2500]);
    expect(levelText([1000, 1200, 1400])).toBe('1000–1599');
    expect(levelText([0, 1000])).toBe('under 1200');
    expect(levelText([2200, 2500])).toBe('2200+');
  });
});

describe('games that reached a position', () => {
  it('lists library games through and ending at a position', async () => {
    await putChapter({ id: 'g1', set: 'library', name: 'a', pgn: '[White "Tal"]\n[Black "Botvinnik"]\n[Date "1960.03.15"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 1-0\n' });
    await putChapter({ id: 'g2', set: 'library', name: 'b', pgn: '[White "Kasparov"]\n[Black "Karpov"]\n[Result "0-1"]\n\n1. e4 c5 0-1\n' });
    const start = await localExplorer('library', START_FEN);
    expect(start.games.map((g) => g.id).sort()).toEqual(['g1', 'g2']);
    const end = mainline(parseGame('1. e4 e5 2. Nf3 *').root).at(-1).fen;
    const r = await localExplorer('library', end);
    expect(r.games).toEqual([{ id: 'g1', white: 'Tal', black: 'Botvinnik', year: '1960', result: '1-0' }]);
    expect(r.total).toBe(0); // the game ended there: no next move to count
  });
});

describe('transpositions', () => {
  const chapters = [
    { id: 'a', set: 'white', name: 'Italian', kind: 'repertoire', pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *' },
    { id: 'b', set: 'plans', name: 'Italian plan', kind: 'plan', pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 *' },
    { id: 'c', set: 'white', name: 'Other order', kind: 'repertoire', pgn: '1. e4 e5 2. Bc4 Bc5 3. Nf3 Nc6 4. c3 *' },
    { id: 'd', set: 'library', name: 'game', kind: 'game', pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *' },
  ];
  const idx = buildPositionIndex(chapters);
  const n = mainline(parseGame(chapters[0].pgn).root).at(-1);
  const path = mainline(parseGame(chapters[0].pgn).root).slice(1).map((x) => x.uci).join(' ');

  it('lists the other chapters with the position and marks other move orders', () => {
    const list = alsoIn(idx, n.fen, path, 'a');
    expect(list.map((e) => [e.id, e.transposition])).toEqual([['b', false], ['c', true]]);
  });

  it('leaves out library games and the first few moves', () => {
    expect(alsoIn(idx, n.fen, path, 'x').some((e) => e.id === 'd')).toBe(false);
    const early = mainline(parseGame(chapters[0].pgn).root)[2].fen; // after 1...e5
    expect(alsoIn(idx, early, 'e2e4 e7e5', 'a')).toEqual([]);
  });
});

describe('device sync: merging', () => {
  const base = (over = {}) => ({ app: 'chess-study', version: 2, chapters: [], srs: [], games: [], settings: {}, ...over });

  it('keeps the newer chapter, applies deletions, and keeps chapters from both sides', () => {
    const local = base({ chapters: [{ id: 'x', name: 'mine', updated: 200 }, { id: 'gone', updated: 50 }, { id: 'l', updated: 1 }], settings: {} });
    const remote = base({ chapters: [{ id: 'x', name: 'theirs', updated: 100 }, { id: 'r', updated: 1 }], settings: { tombstones: { gone: 60 } } });
    const m = mergeData(local, remote);
    expect(m.chapters.find((c) => c.id === 'x').name).toBe('mine');
    expect(m.chapters.map((c) => c.id).sort()).toEqual(['l', 'r', 'x']);
    expect(m.settings.tombstones.gone).toBe(60);
  });

  it('a chapter edited after it was deleted elsewhere survives', () => {
    const m = mergeData(base({ chapters: [{ id: 'x', updated: 300 }] }), base({ settings: { tombstones: { x: 200 } } }));
    expect(m.chapters).toHaveLength(1);
  });

  it('keeps the drill card reviewed last, and merges the review log by day', () => {
    const m = mergeData(
      base({ srs: [{ key: 'k', reps: 1, lastReview: 10 }], settings: { reviewLog: { '2026-11-30': 5, '2026-12-01': 2 } } }),
      base({ srs: [{ key: 'k', reps: 4, lastReview: 20 }, { key: 'k2', reps: 1 }], settings: { reviewLog: { '2026-12-01': 7 } } }),
    );
    expect(m.srs.find((c) => c.key === 'k').reps).toBe(4);
    expect(m.srs).toHaveLength(2);
    expect(m.settings.reviewLog).toEqual({ '2026-11-30': 5, '2026-12-01': 7 });
  });

  it('prefers analysed games, and the newer change of a setting', () => {
    const m = mergeData(
      base({ games: [{ id: 'g', analysis: null }], settings: { dailyGoal: 10, settingTimes: { dailyGoal: 5 }, focusSections: ['evans'], engineKind: 'full' } }),
      base({ games: [{ id: 'g', analysis: { flags: [] } }], settings: { dailyGoal: 30, settingTimes: { dailyGoal: 9 }, focusSections: ['kid'], settingTimes2: 1 } }),
    );
    expect(m.games[0].analysis).toEqual({ flags: [] });
    expect(m.settings.dailyGoal).toBe(30);
    expect(m.settings.focusSections).toEqual(['evans']); // local, no newer remote change
    expect('engineKind' in syncPayload(m).settings).toBe(false);
  });
});

describe('device sync: GitHub gist', () => {
  function fakeGitHub(existing = null) {
    const state = { gist: existing, calls: [] };
    const fn = async (url, init = {}) => {
      state.calls.push({ url, method: init.method || 'GET', auth: init.headers && init.headers.Authorization });
      const json = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
      if (url.endsWith('/gists?per_page=100')) return json(state.gist ? [{ id: 'G1', description: GIST_DESCRIPTION, files: { [GIST_FILE]: {} } }] : []);
      if (url.endsWith('/gists/G1') && (init.method || 'GET') === 'GET') return json({ files: { [GIST_FILE]: { content: JSON.stringify(state.gist), truncated: false } } });
      if (url.endsWith('/gists/G1') && init.method === 'PATCH') { state.gist = JSON.parse(JSON.parse(init.body).files[GIST_FILE].content); return json({ id: 'G1' }); }
      if (url.endsWith('/gists') && init.method === 'POST') { const b = JSON.parse(init.body); expect(b.public).toBe(false); state.gist = JSON.parse(b.files[GIST_FILE].content); return json({ id: 'G1' }); }
      return json({}, 404);
    };
    fn.state = state;
    return fn;
  }

  it('creates a secret gist on the first sync, without tokens', async () => {
    await putChapter({ id: 'u-white-a', set: 'white', name: 'A', pgn: '1. e4 *', updated: 1 });
    await setSetting('lichessToken', 'lip_secret');
    await setSetting('githubToken', 'ghp_secret');
    const gh = fakeGitHub();
    const r = await syncNow({ token: 'ghp_secret', fetchFn: gh });
    expect(r.pulled).toBe(false);
    expect(gh.state.gist.chapters.map((c) => c.id)).toEqual(['u-white-a']);
    expect(JSON.stringify(gh.state.gist)).not.toMatch(/secret/);
    expect(await getSetting('gistId')).toBe('G1');
    expect(gh.state.calls.every((c) => c.auth === 'Bearer ghp_secret')).toBe(true);
  });

  it('pulls the other device\'s work and pushes the merge', async () => {
    await putChapter({ id: 'u-white-a', set: 'white', name: 'A', pgn: '1. e4 *', updated: 1 });
    await setSetting('engineKind', 'full');
    const gh = fakeGitHub({ app: 'chess-study', version: 2, chapters: [{ id: 'u-black-b', set: 'black', name: 'B', pgn: '1. d4 Nf6 *', updated: 5 }], srs: [{ key: 'k', lastReview: 9, reps: 2 }], games: [], settings: { tombstones: {} } });
    await syncNow({ token: 't', fetchFn: gh, bundles: [] });
    expect((await allChapters()).map((c) => c.id).sort()).toEqual(['u-black-b', 'u-white-a']);
    expect((await allSrs())[0].reps).toBe(2);
    expect(await getSetting('engineKind')).toBe('full'); // device setting untouched
    expect(gh.state.gist.chapters).toHaveLength(2);
  });

  it('carries a deletion to the other device', async () => {
    await putChapter({ id: 'u-white-a', set: 'white', name: 'A', pgn: '1. e4 *', updated: 1 });
    await deleteChapter('u-white-a');
    const gh = fakeGitHub({ app: 'chess-study', version: 2, chapters: [{ id: 'u-white-a', set: 'white', name: 'A', pgn: '1. e4 *', updated: 1 }], srs: [], games: [], settings: {} });
    await syncNow({ token: 't', fetchFn: gh, bundles: [] });
    expect(await allChapters()).toEqual([]);
    expect(gh.state.gist.chapters).toEqual([]);
  });

  it('never puts tokens in a backup file', async () => {
    await setSetting('githubToken', 'ghp_x');
    await setSetting('lichessToken', 'lip_x');
    const b = await exportBackup();
    expect(b.settings.githubToken).toBeUndefined();
    expect(b.settings.lichessToken).toBeUndefined();
  });
});

describe('Lichess game sync', () => {
  const game = (id, over = {}) => ({
    id, variant: 'standard', speed: 'blitz', createdAt: 1000, lastMoveAt: 2000, status: 'mate', winner: 'white',
    players: { white: { user: { name: 'Me', id: 'me' }, rating: 1500 }, black: { user: { name: 'Them', id: 'them' }, rating: 1480 } },
    opening: { eco: 'C51', name: 'Evans Gambit' }, clock: { initial: 180, increment: 2 },
    pgn: '[Event "Rated blitz game"]\n[White "Me"]\n[Black "Them"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4 1-0\n', ...over,
  });

  it('maps an exported game to a game record', () => {
    const g = lichessGame(game('abc'), 'me');
    expect(g).toMatchObject({ id: 'https://lichess.org/abc', source: 'lichess', myColor: 'white', score: 1, myResult: 'win', eco: 'C51', timeClass: 'blitz', timeControl: '180+2' });
    expect(lichessGame(game('d', { winner: undefined, status: 'draw' }), 'me').score).toBe(0.5);
    expect(lichessGame(game('l', { winner: 'black', status: 'resign' }), 'me')).toMatchObject({ score: 0, myResult: 'resigned' });
  });

  it('syncs new games and asks only for newer ones next time', async () => {
    const urls = [];
    const fetchFn = async (url) => { urls.push(url); return { ok: true, status: 200, text: async () => [game('a'), game('b', { createdAt: 5000 }), game('v', { variant: 'chess960' })].map((x) => JSON.stringify(x)).join('\n') }; };
    expect(await syncLichess('Me', { fetchFn })).toBe(2);
    expect(await getSetting('lichessSince')).toBe(5000);
    expect(await syncLichess('Me', { fetchFn })).toBe(0); // already stored
    expect(new URL(urls[1]).searchParams.get('since')).toBe('5001');
  });
});

describe('drill cards rescheduled by a game', () => {
  it('are stamped so device sync keeps the change', async () => {
    const { makeDueNow } = await import('../src/srs.js');
    await putSrs({ key: 'k', due: 0, reps: 3, interval: 9 });
    await makeDueNow('k');
    expect((await allSrs())[0].edited).toBeGreaterThan(0);
  });
});
