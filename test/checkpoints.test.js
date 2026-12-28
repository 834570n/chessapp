import { describe, it, expect } from 'vitest';
import { checkpoint, period, waitingCheckpoints } from '../src/checkpoints.js';
import { sizeOf } from '../src/plan.js';
import { chessComOngoing, lichessOngoing, timeLeft, toMove } from '../src/ongoing.js';

const DAY = 864e5;
const NOW = new Date(2027, 0, 6, 12).getTime(); // a Wednesday
const at = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
const size = sizeOf('normal');
const game = (t, extra = {}) => ({ endTime: t, timeClass: 'rapid', deviation: { type: 'opponent', entered: true }, analysis: { version: 2, flags: [] }, ...extra });
const blunder = { analysis: { version: 2, flags: [{ severity: 'blunder' }, { severity: 'blunder' }, { severity: 'blunder' }] } };
const days = (from, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`2026-12-${from + i}`, 10]));

describe('a checkpoint', () => {
  it('covers the last full week or month', () => {
    expect(period('week', NOW)).toMatchObject({ id: '2026-12-28', name: '28 December to 3 January' });
    expect(period('week', NOW, 1)).toMatchObject({ id: '2026-12-21', name: '21 to 27 December' });
    expect(period('month', NOW)).toMatchObject({ id: '2026-12', name: 'December 2026' });
    expect(period('month', NOW, 1).id).toBe('2026-11');
    expect(period('week', NOW, 1).to).toBe(period('week', NOW).from);
  });

  it('counts what you did, next to the time before', () => {
    const data = {
      reviewLog: { ...days(21, 2), ...days(28, 4) }, log: { '2026-12-28': { lines: 1, puzzles: 8 }, '2026-12-22': { puzzles: 5 } }, puzzleState: { history: { '2026-12-22': 850, '2026-12-30': 910, '2027-01-05': 999 } },
      games: [game(at(2026, 12, 29)), game(at(2027, 1, 2)), game(at(2027, 1, 2), { timeClass: 'daily' }), game(at(2027, 1, 2), { timeClass: 'blitz', analysis: null }), game(at(2027, 1, 5))],
    };
    const c = checkpoint('week', data, size, NOW);
    expect(c.now).toMatchObject({ days: 4, moves: 40, lines: 1, puzzles: 8, slow: 2, correspondence: 1, unreviewed: 0, opening: 1, blunders: 0, rating: 910 });
    expect(c.before).toMatchObject({ days: 2, puzzles: 5, slow: 0, opening: null, blunders: null, rating: 850 });
    expect(c.advice.map((a) => a.text)).toEqual(['Play 3 games of 10 minutes or more each week.']);
  });

  it('says what to change, two things at most, or nothing when you are on track', () => {
    const good = { reviewLog: days(28, 4), log: { '2027-01-01': { puzzles: 8 } }, games: [29, 30, 31].map((d) => game(at(2026, 12, d))) };
    expect(checkpoint('week', good, size, NOW).advice).toEqual([]);
    const poor = { ...good, games: [29, 30, 31].map((d) => game(at(2026, 12, d), { ...blunder, deviation: { type: 'me', entered: true } })) };
    expect(checkpoint('week', poor, size, NOW).advice.map((a) => a.go)).toEqual(['report', 'mistakes']);
    expect(checkpoint('week', { games: [game(at(2026, 12, 29), { analysis: null })] }, size, NOW).advice.map((a) => a.go)).toEqual([null, 'games']);
  });

  it('waits until it is opened, and only if there is something to see', () => {
    const data = { reviewLog: days(28, 2) };
    expect(waitingCheckpoints(data, {}, NOW)).toEqual(['week', 'month']);
    expect(waitingCheckpoints(data, { week: '2026-12-28' }, NOW)).toEqual(['month']);
    expect(waitingCheckpoints(data, { week: '2026-12-28', month: '2026-12' }, NOW + 7 * DAY)).toEqual([]);
    expect(waitingCheckpoints({}, {}, NOW)).toEqual([]);
  });
});

describe('correspondence games being played', () => {
  it('are read from both sites, without their positions', () => {
    const player = (n) => `https://api.chess.com/pub/player/${n}`;
    const chessCom = chessComOngoing({ games: [
      { url: 'a', white: player('me'), black: player('ann'), turn: 'white', move_by: 100, rules: 'chess', fen: 'x' },
      { url: 'b', white: player('bob'), black: player('me'), turn: 'white', move_by: 0, rules: 'chess' },
      { url: 'c', white: player('bob'), black: player('me'), turn: 'black', rules: 'chess960' }] }, ' Me');
    expect(chessCom).toEqual([{ url: 'a', opponent: 'ann', mine: true, moveBy: 100000 }, { url: 'b', opponent: 'bob', mine: false, moveBy: 0 }]);
    const lichess = lichessOngoing({ nowPlaying: [{ fullId: 'q', speed: 'correspondence', isMyTurn: true, secondsLeft: 50, opponent: { username: 'cy' } }, { fullId: 'z', speed: 'rapid', isMyTurn: true }] }, 1000);
    expect(lichess).toEqual([{ url: 'https://lichess.org/q', opponent: 'cy', mine: true, moveBy: 51000 }]);
    expect(toMove([...chessCom, ...lichess]).map((g) => g.opponent)).toEqual(['cy', 'ann']);
  });
  it('say how long is left', () => {
    expect([0.5, 1, 5.9, 50].map((h) => timeLeft(h * 36e5, 0))).toEqual(['within the hour', 'within 1 hour', 'within 5 hours', 'within 2 days']);
  });
});
