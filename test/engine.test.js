import { describe, it, expect } from 'vitest';
import { Engine } from '../src/engine.js';
import { analyzeGameMoves } from '../src/chesscom.js';
import { getGame, putGame } from '../src/db.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// Speaks enough UCI for the Engine class: one depth per tick, and like Stockfish it answers
// "stop" with a bestmove for whatever depth it had reached.
class FakeTransport {
  constructor() { this.listeners = new Set(); this.searched = []; }
  emit(l) { for (const f of [...this.listeners]) f(l); }
  send(cmd) {
    if (cmd.startsWith('position fen ')) this.fen = cmd.slice(13);
    if (cmd === 'stop' && this.timer) this.finish();
    if (cmd.startsWith('go depth ')) {
      const depth = Number(cmd.slice(9));
      this.searched.push(this.fen);
      this.d = 0;
      this.timer = setInterval(() => {
        this.d++;
        const pv = this.fen.split(' ')[1] === 'w' ? 'a2a3' : 'a7a6';
        this.emit(`info depth ${this.d} multipv 1 score cp ${this.d} pv ${pv}`);
        if (this.d >= depth) this.finish();
      }, 1);
    }
  }
  finish() { clearInterval(this.timer); this.timer = null; this.emit('bestmove 0000'); }
  close() { clearInterval(this.timer); this.timer = null; this.emit('__closed__'); }
}

function fakeEngine() {
  const e = new Engine();
  e.transport = new FakeTransport();
  e.kind = 'lite';
  return e;
}

const GAME = { id: 'g', pgn: '1. e4 e5 2. Nf3 Nc6 *', myColor: 'white' };

describe('Engine', () => {
  it('stop ends only the analysis of the board that asks', async () => {
    const e = fakeEngine();
    const board = {};
    const review = e.analyse(START, { depth: 12 });
    await new Promise((r) => setTimeout(r, 3));
    e.stop(board);
    expect((await review)[0].depth).toBe(12);

    const mine = e.analyse(START, { depth: 500, owner: board });
    await new Promise((r) => setTimeout(r, 3));
    e.stop(board);
    expect((await mine)[0]?.depth ?? 0).toBeLessThan(500);
  });

  it('drops a board\'s waiting positions once it has moved on', async () => {
    const e = fakeEngine();
    const board = {};
    const review = e.analyse(START, { depth: 12 });
    const stale = START.replace('0 1', '0 2');
    const fresh = START.replace('0 1', '0 3');
    const a = e.analyse(stale, { depth: 5, owner: board });
    e.stop(board);
    const b = e.analyse(fresh, { depth: 5, owner: board });
    expect(await a).toEqual([]);
    expect((await b)[0].depth).toBe(5);
    await review;
    expect(e.transport.searched).toEqual([START, fresh]);
  });

  it('fails a running analysis when the engine is shut down, and works again afterwards', async () => {
    const e = fakeEngine();
    const p = e.analyse(START, { depth: 500 });
    await new Promise((r) => setTimeout(r, 3));
    e.stopTransport();
    await expect(p).rejects.toThrow(/engine/i);
    e.transport = new FakeTransport();
    expect((await e.analyse(START, { depth: 2 }))[0].depth).toBe(2);
  });
});

describe('game review', () => {
  it('reaches full depth at every position while a board steps through moves', async () => {
    await putGame(GAME);
    const e = fakeEngine();
    const board = {};
    const stepping = setInterval(() => { e.stop(board); e.analyse(START, { depth: 20, owner: board }); }, 5);
    const a = await analyzeGameMoves(e, GAME, { depth: 12 });
    clearInterval(stepping);
    e.stop(board);
    // The fake engine's score is its depth (from the side to move).
    expect(a.evals.map((v) => Math.round(Math.abs(v) * 100))).toEqual([12, 12, 12, 12, 12]);
  });

  it('saves nothing when the engine is shut down part way', async () => {
    await putGame(GAME);
    const e = fakeEngine();
    const p = analyzeGameMoves(e, GAME, { depth: 500 });
    await new Promise((r) => setTimeout(r, 3));
    e.stopTransport();
    await expect(p).rejects.toThrow();
    expect((await getGame('g')).analysis).toBeUndefined();
  });
});
