import { describe, it, expect } from 'vitest';
import { putChapter } from '../src/db.js';
import { repertoireIndex } from '../src/repertoire.js';
import { findDeviation, gameNodes, deviationReport, refreshDeviations } from '../src/chesscom.js';
import { fenKey } from '../src/pgn.js';
import { putGame, getGame } from '../src/db.js';

describe('refreshDeviations', () => {
  it('judges saved games again only when the repertoire changed or a game was never compared', async () => {
    await whiteIndex();
    const game = { id: 'g', pgn: '1. e4 e5 2. Bc4 *', myColor: 'white', score: 1, deviation: null };
    await putGame(game);
    expect(await refreshDeviations()).toBe(true);
    expect((await getGame('g')).deviation).toMatchObject({ type: 'me', played: 'Bc4' });
    expect(await refreshDeviations()).toBe(false);
    await putChapter({ id: 'w', set: 'white', name: 'Bishop', kind: 'repertoire', orientation: 'white', pgn: '1. e4 e5 2. Bc4 *', order: 0 });
    expect(await refreshDeviations()).toBe(true);
    expect((await getGame('g')).deviation.type).toBe('complete');
  });
});

const REP = '1. e4 e5 (1... c5 2. Nf3) 2. Nf3 Nc6 3. Bc4 *';

async function whiteIndex() {
  await putChapter({ id: 'w', set: 'white', name: 'Italian', kind: 'repertoire', orientation: 'white', pgn: REP, order: 0 });
  return repertoireIndex('white');
}

describe('gameNodes', () => {
  it('ignores Chess.com clock comments', () => {
    const nodes = gameNodes('[Event "Live"]\n\n1. e4 {[%clk 0:09:58]} 1... e5 {[%clk 0:09:57]} 2. Nf3 1-0');
    expect(nodes.slice(1).map((n) => n.san)).toEqual(['e4', 'e5', 'Nf3']);
  });
});

describe('findDeviation', () => {
  it('reports my own deviation with the repertoire move', async () => {
    const idx = await whiteIndex();
    const d = findDeviation(gameNodes('1. e4 e5 2. Bc4 *'), 'white', idx);
    expect(d).toMatchObject({ type: 'me', ply: 2, played: 'Bc4', expected: ['Nf3'], chapterId: 'w' });
  });

  it('reports an opponent deviation with what my prep covers', async () => {
    const idx = await whiteIndex();
    const d = findDeviation(gameNodes('1. e4 e6 2. d4 *'), 'white', idx);
    expect(d).toMatchObject({ type: 'opponent', ply: 1, played: 'e6' });
    expect(d.expected.sort()).toEqual(['c5', 'e5']);
  });

  it('reports a game that followed the prep to its end', async () => {
    const idx = await whiteIndex();
    expect(findDeviation(gameNodes('1. e4 c5 2. Nf3 d6 3. d4 *'), 'white', idx)).toMatchObject({ type: 'complete', ply: 3 });
  });

  it('follows a transposition back into the repertoire', async () => {
    await putChapter({ id: 'q', set: 'white', name: 'QG', kind: 'repertoire', orientation: 'white', pgn: '1. d4 d5 2. Nf3 Nf6 3. c4 *', order: 0 });
    const idx = await repertoireIndex('white');
    expect(findDeviation(gameNodes('1. d4 Nf6 2. Nf3 d5 3. c4 *'), 'white', idx)).toMatchObject({ type: 'complete' });
    // Back in the repertoire, then out again: the last departure counts.
    expect(findDeviation(gameNodes('1. d4 Nf6 2. Nf3 d5 3. e3 *'), 'white', idx)).toMatchObject({ type: 'me', ply: 4, played: 'e3', entered: true });
    // It never comes back.
    expect(findDeviation(gameNodes('1. d4 Nf6 2. Nf3 g6 3. c4 *'), 'white', idx)).toMatchObject({ type: 'opponent', ply: 1 });
  });
});

describe('deviationReport', () => {
  it('groups deviations by position and tallies the moves played', () => {
    const dev = { type: 'me', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', played: 'd6', expected: ['Nc6'], name: 'Italian', chapterId: 'w' };
    const games = [
      { id: 'a', myColor: 'black', score: 0, deviation: dev },
      { id: 'b', myColor: 'black', score: 1, deviation: { ...dev, played: 'd6' } },
      { id: 'c', myColor: 'black', score: 0.5, deviation: { ...dev, played: 'Nf6' } },
      { id: 'd', myColor: 'white', score: 1, deviation: { type: 'complete', ply: 4 } },
    ];
    const r = deviationReport(games);
    expect(r.mine).toHaveLength(1);
    expect(r.mine[0]).toMatchObject({ count: 3, score: 1.5 });
    expect([...r.mine[0].played]).toEqual([['d6', 2], ['Nf6', 1]]);
    expect(r.outOf.complete).toBe(1);
  });

  const reportFor = async (pgn) => {
    const idx = await whiteIndex();
    return deviationReport([{ id: 'x', myColor: 'white', score: 0, deviation: findDeviation(gameNodes(pgn), 'white', idx) }]);
  };

  it('counts a game that left on move one as never entering, and still lists the move', async () => {
    const r = await reportFor('1. d4 d5 2. c4 *');
    expect(r.outOf.none).toBe(1);
    expect(r.mine[0].played.get('d4')).toBe(1);
  });

  it('does not count a game that entered and left later', async () => {
    expect((await reportFor('1. e4 e6 2. d4 *')).outOf.none).toBe(0);
  });

  it('does not count a game that reached the repertoire by another move order', async () => {
    // 1.Nf3 e5 2.e4 is the position after 1.e4 e5 2.Nf3.
    expect((await reportFor('1. Nf3 e5 2. e4 Nc6 *')).outOf.none).toBe(0);
  });

  it('keeps moves you have not learned apart from mistakes', async () => {
    const idx = await whiteIndex();
    const deviation = findDeviation(gameNodes('1. e4 e5 2. Bc4 *'), 'white', idx);
    const games = [{ id: 'x', myColor: 'white', score: 0, deviation }];
    const none = deviationReport(games, new Set());
    expect([none.mine.length, none.unlearned.length]).toEqual([0, 1]);
    const known = deviationReport(games, new Set([fenKey(deviation.fen)]));
    expect([known.mine.length, known.unlearned.length]).toEqual([1, 0]);
  });

  it('counts games compared before this was tracked', () => {
    const deviation = { type: 'opponent', ply: 0, fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', played: 'c4', expected: ['e4'], name: 'KID', chapterId: 'k' };
    expect(deviationReport([{ id: 'x', myColor: 'black', score: 0, deviation }]).outOf.none).toBe(1);
  });
});
