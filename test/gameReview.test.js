import { describe, it, expect } from 'vitest';
import { getChapter, putChapter, chaptersBySet, deleteChapter } from '../src/db.js';
import { importPgnText, repertoireIndex } from '../src/repertoire.js';
import { analyzeGameMoves, findBookExit, gameNodes } from '../src/chesscom.js';
import { fetchClubPgn } from '../src/lichess.js';
import { mergeData } from '../src/sync.js';
import { reviewGame, keyMoments } from '../src/review.js';
import { libraryReviewGame, myReviewGame, describeBookExit } from '../src/gameReview.js';
import { newGamesOnly } from '../src/views/library.js';

const PGN = '[Event "Club night"]\n[Site "https://lichess.org/abcdefgh"]\n[White "Ann"]\n[Black "Bob"]\n[WhiteElo "1500"]\n[Date "2024.01.02"]\n[Result "1-0"]\n\n1. e4 { Best by test } e5 2. Nf3 Qh4 (2... Nc6) 3. Nxh4 1-0\n';
const EVALS = [0.3, 0.3, 0.3, 0.3, 9, 9];
const PVS = [['e2e4'], ['e7e5'], ['g1f3'], ['b8c6'], ['f3h4', 'g7g5'], []];

// Stands in for Stockfish: answers each position of the game with the values above.
function fakeEngine(nodes) {
  return { analyse: async (fen) => { const i = nodes.findIndex((n) => n.fen === fen); return [{ score: EVALS[i], pv: PVS[i], san: [] }]; } };
}

async function addClubGame() {
  await importPgnText(PGN, 'library', { level: 'club' });
  return (await chaptersBySet('library'))[0];
}

describe('games between other people', () => {
  it('judges both sides and names them White and Black', () => {
    const r = reviewGame(gameNodes(PGN), { evals: EVALS, pvs: PVS, mates: [] }, null);
    expect(r.moments.map((m) => [m.ply, m.severity, m.mine])).toEqual([[3, 'blunder', false], [4, 'good', false]]);
    expect(r.flags).toMatchObject([{ ply: 3, side: 'black', severity: 'blunder', best: 'Nc6' }]);
    expect(keyMoments(r.moments, null, { neutral: true }).map((m) => m.ply)).toEqual([3, 4]);
    const old = reviewGame(gameNodes(PGN), { evals: EVALS }, null);
    expect(old.moments[0].text).toMatch(/for Black/);
    expect(JSON.stringify([r, old])).not.toMatch(/\byour?\b/i);
  });

  it('finds where the game leaves the repertoire it follows longest', async () => {
    const add = (id, orientation, pgn) => putChapter({ id, set: orientation, name: id, kind: 'repertoire', orientation, pgn, order: 0 });
    await add('Italian', 'white', '1. e4 e5 2. Nf3 Nc6 3. Bc4 *');
    await add('French', 'black', '1. e4 e6 *');
    const idx = { white: await repertoireIndex('white'), black: await repertoireIndex('black') };
    const d = findBookExit(gameNodes(PGN), idx);
    expect(d).toMatchObject({ color: 'white', type: 'opponent', ply: 3, played: 'Qh4', expected: ['Nc6'] });
    expect(describeBookExit(d).text).toBe('The game leaves your White repertoire here: Black played Qh4, your repertoire has Nc6 (Italian).');
    expect(describeBookExit(findBookExit(gameNodes('1. e4 e6 2. d4 *'), idx))).toMatchObject({ ply: null, summary: expect.stringMatching(/Black repertoire/) });
    expect(findBookExit(gameNodes('1. d4 d5 *'), idx)).toBe(null);
  });
});

describe('library games in the review', () => {
  it('keeps notes and variations, and saves the review with the game', async () => {
    const ch = await addClubGame();
    expect(ch.level).toBe('club');
    const game = await libraryReviewGame(ch);
    expect(game.title).toBe('Ann (1500) – Bob · Club night, 2024.01.02 · 1-0');
    expect(game.link.href).toBe('https://lichess.org/abcdefgh');
    expect(game.nodes[1].comment).toBe('Best by test');
    expect(game.nodes[3].children).toHaveLength(2);
    await analyzeGameMoves(fakeEngine(game.nodes), game.record, { save: game.save });
    const saved = await getChapter(ch.id);
    expect(saved).toMatchObject({ pgn: ch.pgn, level: 'club', updated: ch.updated, analysis: { version: 2, evals: EVALS } });
    expect(saved).not.toHaveProperty('myColor');
  });

  it('does not bring back a game removed during its review', async () => {
    const ch = await addClubGame();
    const game = await libraryReviewGame(ch);
    await deleteChapter(ch.id);
    await analyzeGameMoves(fakeEngine(game.nodes), game.record, { save: game.save });
    expect(await getChapter(ch.id)).toBeUndefined();
  });

  it('keeps the review when the same game is imported again, and through device sync', async () => {
    const ch = await addClubGame();
    const analysis = { version: 2, evals: EVALS, flags: [] };
    await putChapter({ ...ch, analysis });
    await importPgnText(PGN, 'library');
    expect(await getChapter(ch.id)).toMatchObject({ analysis, level: 'club' });

    const side = (c) => ({ app: 'chess-study', version: 2, chapters: [c], srs: [], games: [], settings: {} });
    const newer = { ...ch, updated: ch.updated + 5 };
    expect(mergeData(side(newer), side({ ...ch, analysis })).chapters[0]).toMatchObject({ updated: ch.updated + 5, analysis });
    expect(mergeData(side({ ...newer, pgn: 'other' }), side({ ...ch, analysis })).chapters[0].analysis).toBeUndefined();
  });

  it('skips games already in the library', async () => {
    const ch = await addClubGame();
    const other = PGN.replace('abcdefgh', 'zzzzzzzz');
    expect(newGamesOnly(`${PGN}\n${other}`, [ch])).toEqual([expect.stringContaining('zzzzzzzz')]);
  });
});

describe('my games in the review', () => {
  it('words the book exit from my side', () => {
    const g = myReviewGame({ id: 'https://www.chess.com/game/1', pgn: PGN, white: 'Ann', black: 'Bob', whiteRating: 1500, blackRating: 1400, myColor: 'black', myResult: 'resigned', deviation: { type: 'me', ply: 3, expected: ['Nc6'], name: 'Open games' } });
    expect(g).toMatchObject({ myColor: 'black', orientation: 'black', book: { ply: 3, cls: 'hl-bad' }, link: { label: 'View on Chess.com' } });
    expect(g.book.text).toMatch(/^You left your repertoire here/);
  });

  it('links only to a website, as a game can come from a backup file', () => {
    const g = (id) => myReviewGame({ id, pgn: PGN, white: 'Ann', black: 'Bob', myColor: 'white', myResult: 'win' }).link;
    expect(g('https://lichess.org/abcdefgh').href).toBe('https://lichess.org/abcdefgh');
    expect(g('javascript:alert(1)')).toBe(null);
  });
});

describe('fetchClubPgn', () => {
  const run = async (text, { status = 200, body = PGN, profile = 200 } = {}) => {
    let url; let sent;
    const pgn = await fetchClubPgn(text, { fetchFn: async (u, opts = {}) => {
      const isProfile = new URL(u).pathname.startsWith('/api/user/');
      const st = isProfile ? profile : status;
      if (!isProfile) { url = new URL(u); sent = opts.body; }
      return { ok: st === 200, status: st, text: async () => body };
    } });
    return { url, sent, pgn };
  };
  it('reads a game link, in the forms Lichess uses', async () => {
    for (const t of ['https://lichess.org/abcdefgh', 'https://lichess.org/abcdefghIJKL', 'lichess.org/abcdefgh/black#12', 'https://lichess.org/game/abcdefgh']) {
      const { url, sent } = await run(t);
      expect([url.pathname, sent]).toEqual(['/api/games/export/_ids', 'abcdefgh']);
    }
  });
  it('reads a username or profile link', async () => {
    for (const t of ['some_player', '@some_player', 'https://lichess.org/@/some_player']) {
      const { url } = await run(t);
      expect(url.pathname).toBe('/api/games/user/some_player');
      expect(url.searchParams.get('max')).toBe('20');
    }
  });
  it('leaves out variants and unfinished games', async () => {
    const variant = PGN.replace('[Result', '[Variant "Chess960"]\n[Result');
    const live = PGN.replaceAll('1-0', '*');
    expect((await run('some_player', { body: `${variant}\n${PGN}\n${live}` })).pgn).toBe(PGN);
    await expect(run('lichess.org/abcdefgh', { body: variant })).rejects.toThrow(/No finished standard game/);
    await expect(run('lichess.org/abcdefgh', { body: '' })).rejects.toThrow(/No finished standard game/);
  });
  it('explains what went wrong', async () => {
    await expect(run('two words')).rejects.toThrow(/link or a Lichess username/);
    await expect(run('nobody', { status: 404, profile: 404 })).rejects.toThrow('Lichess user not found');
    await expect(run('some_player', { status: 404 })).rejects.toThrow(/would not send/);
    await expect(run('some_player', { body: '<!DOCTYPE html>' })).rejects.toThrow(/web page/);
  });
});
