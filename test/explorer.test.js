import { describe, it, expect } from 'vitest';
import { putChapter, putGame } from '../src/db.js';
import { remoteExplorer, localExplorer, explorerUrl, invalidateLocalExplorer } from '../src/explorer.js';
import { START_FEN } from '../src/pgn.js';

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const MASTERS = {
  white: 30, draws: 50, black: 20,
  moves: [
    { uci: 'c7c5', san: 'c5', white: 20, draws: 30, black: 10, averageRating: 2400 },
    { uci: 'e7e5', san: 'e5', white: 10, draws: 20, black: 10, averageRating: 2410 },
  ],
  opening: { eco: 'B00', name: "King's Pawn Game" },
};

function fakeFetch(responses) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    const r = responses.shift();
    return { ok: r.status === 200, status: r.status, json: async () => r.body };
  };
  fn.calls = calls;
  return fn;
}

describe('explorerUrl', () => {
  it('builds a masters query for a position', () => {
    const u = new URL(explorerUrl('masters', AFTER_E4));
    expect(u.origin + u.pathname).toBe('https://explorer.lichess.ovh/masters');
    expect(u.searchParams.get('fen')).toBe(AFTER_E4);
  });

  it('adds speed and rating filters for the Lichess database', () => {
    const u = new URL(explorerUrl('lichess', AFTER_E4, { speeds: ['blitz', 'rapid'], ratings: [1800, 2000] }));
    expect(u.pathname).toBe('/lichess');
    expect(u.searchParams.get('speeds')).toBe('blitz,rapid');
    expect(u.searchParams.get('ratings')).toBe('1800,2000');
  });
});

describe('remoteExplorer', () => {
  it('returns moves with totals and shares', async () => {
    const f = fakeFetch([{ status: 200, body: MASTERS }]);
    const r = await remoteExplorer('masters', AFTER_E4, { fetchFn: f });
    expect(r.total).toBe(100);
    expect(r.moves.map((m) => [m.san, m.total, m.share])).toEqual([['c5', 60, 0.6], ['e5', 40, 0.4]]);
    expect(r.opening).toEqual({ eco: 'B00', name: "King's Pawn Game" });
  });

  it('serves a repeat lookup from the cache', async () => {
    const f = fakeFetch([{ status: 200, body: MASTERS }]);
    await remoteExplorer('masters', AFTER_E4, { fetchFn: f });
    const again = await remoteExplorer('masters', AFTER_E4, { fetchFn: f });
    expect(f.calls).toHaveLength(1);
    expect(again.total).toBe(100);
    expect(again.cached).toBe(true);
  });

  it('ignores move counters when caching', async () => {
    const f = fakeFetch([{ status: 200, body: MASTERS }]);
    await remoteExplorer('masters', AFTER_E4, { fetchFn: f });
    await remoteExplorer('masters', AFTER_E4.replace(' 0 1', ' 4 9'), { fetchFn: f });
    expect(f.calls).toHaveLength(1);
  });

  it('sends the Lichess token as a bearer header', async () => {
    const f = fakeFetch([{ status: 200, body: MASTERS }]);
    await remoteExplorer('lichess', AFTER_E4, { fetchFn: f, token: 'lip_abc' });
    expect(f.calls[0].init.headers.Authorization).toBe('Bearer lip_abc');
  });

  it('explains a missing or rejected token', async () => {
    const f = fakeFetch([{ status: 401, body: null }]);
    await expect(remoteExplorer('lichess', AFTER_E4, { fetchFn: f })).rejects.toThrow(/token/i);
  });

  it('explains a rate limit', async () => {
    const f = fakeFetch([{ status: 429, body: null }]);
    await expect(remoteExplorer('masters', AFTER_E4, { fetchFn: f })).rejects.toThrow(/rate limit/i);
  });

  it('uses a stale cached answer when offline', async () => {
    const f = fakeFetch([{ status: 200, body: MASTERS }]);
    await remoteExplorer('masters', AFTER_E4, { fetchFn: f, now: 0 });
    const offline = async () => { throw new TypeError('Failed to fetch'); };
    const r = await remoteExplorer('masters', AFTER_E4, { fetchFn: offline, now: 400 * 86400e3 });
    expect(r.total).toBe(100);
    expect(r.stale).toBe(true);
  });
});

describe('localExplorer', () => {
  it('counts moves and results from library games', async () => {
    invalidateLocalExplorer();
    await putChapter({ id: 'g1', set: 'library', kind: 'game', name: 'a', pgn: '[Result "1-0"]\n\n1. e4 e5 2. Nf3 1-0\n' });
    await putChapter({ id: 'g2', set: 'library', kind: 'game', name: 'b', pgn: '[Result "0-1"]\n\n1. e4 c5 0-1\n' });
    await putChapter({ id: 'g3', set: 'library', kind: 'game', name: 'c', pgn: '[Result "1/2-1/2"]\n\n1. d4 d5 1/2-1/2\n' });
    const r = await localExplorer('library', START_FEN);
    expect(r.total).toBe(3);
    expect(r.moves.map((m) => [m.san, m.white, m.draws, m.black])).toEqual([['e4', 1, 0, 1], ['d4', 0, 1, 0]]);
    const e4 = await localExplorer('library', AFTER_E4);
    expect(e4.moves.map((m) => m.san).sort()).toEqual(['c5', 'e5']);
    expect(e4.moves.find((m) => m.san === 'c5').games).toEqual(['g2']);
  });

  it('builds the "my games" source from synced games', async () => {
    invalidateLocalExplorer();
    await putGame({ id: 'x', pgn: '[Result "1-0"]\n\n1. e4 {[%clk 0:05:00]} e5 1-0', score: 1, myColor: 'white' });
    const r = await localExplorer('mine', START_FEN);
    expect(r.moves.map((m) => [m.san, m.white])).toEqual([['e4', 1]]);
  });
});

import { formatCount } from '../src/explorer.js';
describe('formatCount', () => {
  it('keeps small numbers as they are', () => expect(formatCount(950)).toBe('950'));
  it('shortens thousands', () => expect(formatCount(35400)).toBe('35k'));
  it('shows one decimal under ten thousand', () => expect(formatCount(1250)).toBe('1.3k'));
  it('shortens millions', () => expect(formatCount(1234567)).toBe('1.2M'));
});

import { peekExplorer, warmExplorer, clearExplorerMemo } from '../src/explorer.js';
describe('peekExplorer and warmExplorer', () => {
  it('remembers answers already fetched this session', async () => {
    clearExplorerMemo();
    const f = fakeFetch([{ status: 200, body: MASTERS }]);
    expect(peekExplorer('masters', AFTER_E4)).toBeNull();
    await remoteExplorer('masters', AFTER_E4, { fetchFn: f });
    expect(peekExplorer('masters', AFTER_E4).moves[0].san).toBe('c5');
  });

  it('loads saved answers without touching the network', async () => {
    const f = fakeFetch([{ status: 200, body: MASTERS }]);
    await remoteExplorer('masters', AFTER_E4, { fetchFn: f });
    clearExplorerMemo();
    const offline = async () => { throw new Error('should not fetch'); };
    await warmExplorer('masters', [AFTER_E4, START_FEN], { fetchFn: offline });
    expect(peekExplorer('masters', AFTER_E4).total).toBe(100);
    expect(peekExplorer('masters', START_FEN)).toBeNull();
  });
});

describe('waiting out a rate limit during long runs', () => {
  it('waits and retries when a request fails while online', async () => {
    let calls = 0;
    const flaky = async () => {
      calls++;
      if (calls === 1) throw new TypeError('Failed to fetch');
      return { ok: true, status: 200, json: async () => MASTERS };
    };
    const waits = [];
    const r = await remoteExplorer('masters', AFTER_E4, { fetchFn: flaky, retryWait: 5, onWait: (ms) => waits.push(ms) });
    expect(r.total).toBe(100);
    expect(waits).toEqual([5]);
  });

  it('waits and retries on a 429', async () => {
    const f = fakeFetch([{ status: 429, body: null }, { status: 200, body: MASTERS }]);
    const r = await remoteExplorer('masters', AFTER_E4, { fetchFn: f, retryWait: 5 });
    expect(r.total).toBe(100);
  });

  it('gives up after one retry', async () => {
    const down = async () => { throw new TypeError('Failed to fetch'); };
    await expect(remoteExplorer('masters', AFTER_E4, { fetchFn: down, retryWait: 5 })).rejects.toThrow();
  });
});

describe('castling from the Lichess explorer', () => {
  it('uses the king-to-square form the rest of the app uses', async () => {
    const body = { white: 1, draws: 1, black: 1, moves: [
      { uci: 'e8h8', san: 'O-O', white: 1, draws: 0, black: 0 },
      { uci: 'e1a1', san: 'O-O-O', white: 0, draws: 1, black: 0 },
      { uci: 'e1h1', san: 'Kxh1', white: 0, draws: 0, black: 1 },
    ] };
    const f = fakeFetch([{ status: 200, body }]);
    const r = await remoteExplorer('masters', START_FEN, { fetchFn: f });
    expect(r.moves.map((m) => m.uci).sort()).toEqual(['e1c1', 'e1h1', 'e8g8']);
  });
});
