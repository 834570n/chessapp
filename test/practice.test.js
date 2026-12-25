import { describe, it, expect } from 'vitest';
import { Chess } from 'chess.js';
import { fenKey, START_FEN, parseGame, mainline } from '../src/pgn.js';
import { LEVELS, level, opponentBook, weakMove, opponentMove, gameEnd, practiceRecord } from '../src/practice.js';

const after = (...sans) => { const c = new Chess(); for (const s of sans) c.move(s); return c.fen(); };
const PGN = '1. e4 e5 (1... c5 2. Nf3) 2. Nf3 Nc6 3. Bc4 *';
const never = () => { throw new Error('the engine was not needed'); };

describe('the opponent book', () => {
  const book = opponentBook([{ pgn: PGN }], 'white');
  it('holds only the opponent\'s moves, the main move heavier', () => {
    expect(book.get(fenKey(START_FEN))).toBeUndefined();
    const moves = book.get(fenKey(after('e4')));
    expect(moves.map((m) => m.san)).toEqual(['e5', 'c5']);
    expect(moves[0].weight).toBeGreaterThan(moves[1].weight);
  });
  it('holds White\'s moves when you play Black', () => {
    expect(opponentBook([{ pgn: PGN }], 'black').get(fenKey(START_FEN)).map((m) => m.san)).toEqual(['e4']);
  });
});

describe('the opponent\'s move', () => {
  const book = opponentBook([{ pgn: PGN }], 'white');
  const lv = level('even');
  it('comes from your lines at the start, without the engine', async () => {
    expect(await opponentMove({ fen: after('e4'), ply: 1, book, lv, analyse: never, random: () => 0 })).toEqual({ uci: 'e7e5', strayed: false });
  });
  it('sometimes leaves your lines later, with a move they do not have', async () => {
    const lines = [{ score: 0.3, pv: ['b8c6'] }, { score: 0.4, pv: ['g8f6'] }];
    const m = await opponentMove({ fen: after('e4', 'e5', 'Nf3'), ply: 5, book, lv, analyse: async () => lines, random: () => 0 });
    expect(m).toEqual({ uci: 'g8f6', strayed: true });
  });
  it('is not a surprise when your line has simply ended', async () => {
    const fen = after('e4', 'e5', 'Nf3', 'Nc6', 'Bc4');
    expect(await opponentMove({ fen, ply: 5, book, lv, analyse: async () => [{ score: 0, pv: ['f8c5'] }] })).toEqual({ uci: 'f8c5', strayed: false });
  });
  it('is legal even if the engine finds nothing', async () => {
    const fen = after('e4', 'e5', 'Nf3', 'Nc6', 'Bc4');
    const { uci } = await opponentMove({ fen, ply: 5, book, lv, analyse: async () => [] });
    expect(() => new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4) })).not.toThrow();
  });
});

describe('weakened moves', () => {
  const black = after('e4');
  const lines = [{ score: 0, pv: ['good'] }, { score: 1, pv: ['poor'] }, { score: 9, pv: ['awful'] }];
  const share = (lv, uci) => {
    let n = 0; let seed = 1;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 4000; i++) if (weakMove(lines, black, lv, random) === uci) n++;
    return n / 4000;
  };
  it('judges scores from the side to move and prefers the better move', () => {
    for (const lv of LEVELS) expect(share(lv, 'good')).toBeGreaterThan(share(lv, 'poor'));
  });
  it('errs less on harder levels', () => {
    const errs = LEVELS.map((lv) => 1 - share(lv, 'good'));
    expect(errs[0]).toBeGreaterThan(errs[1]);
    expect(errs[1]).toBeGreaterThan(errs[2]);
  });
});

describe('the end of a game', () => {
  it('names the winner of a checkmate, and draws', () => {
    expect(gameEnd(new Chess())).toBeNull();
    expect(gameEnd(new Chess(after('f3', 'e5', 'g4', 'Qh4#')))).toEqual({ result: '0-1', reason: 'checkmate' });
    expect(gameEnd(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).reason).toBe('stalemate');
    expect(gameEnd(new Chess('7k/8/6K1/8/8/8/8/8 b - - 0 1')).result).toBe('1/2-1/2');
  });
  it('is saved from your side as a game that can be reviewed', () => {
    const r = practiceRecord({ sans: ['f3', 'e5', 'g4', 'Qh4#'], myColor: 'black', result: '0-1', opening: 'Test', levelName: 'Medium', now: 5 });
    expect(r).toMatchObject({ id: 'practice-5', source: 'practice', score: 1, myResult: 'won', black: 'You' });
    expect(mainline(parseGame(r.pgn).root).slice(1).map((n) => n.san)).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(practiceRecord({ sans: ['e4'], myColor: 'white', result: '1/2-1/2', opening: 'T', levelName: 'M' }).score).toBe(0.5);
  });
});
