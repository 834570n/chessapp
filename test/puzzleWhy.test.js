import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { PATH } from '../src/path.js';
import { unpack } from '../src/puzzles.js';
import { explainPuzzleMove } from '../src/puzzleWhy.js';

const all = unpack(JSON.parse(readFileSync('public/data/puzzles.json', 'utf8')));
const parts = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
// A puzzle's first position and the moves that solve it, or the position and moves of your own.
const at = (id) => { const p = all.find((x) => x.id === id); const g = new Chess(p.fen); g.move(parts(p.moves[0])); return [g.fen(), p.moves.slice(1)]; };
const why = ([fen, solution], san, ...lines) => { const m = new Chess(fen).move(san); return explainPuzzleMove(fen, { san: m.san, uci: m.from + m.to + (m.promotion || '') }, solution, ...lines); };

describe('a wrong try in a puzzle', () => {
  it('says what a good move misses, where it used to say "from winning to winning"', () => {
    const text = why(at('ndpON'), 'Nxf2', { score: -100, mate: 1, pv: ['f6f2'] }, { score: -5, pv: ['c1g5', 'f2d1', 'g5f6', 'd1e3', 'f6g5', 'e3c2'] });
    expect(text).toBe('Nxf2 wins a pawn, but there is a checkmate in one move here. Look at every check.');
  });

  it('says what the move loses and to which answer', () => {
    expect(why(at('v1Z1M'), 'dxe4', { score: -5, pv: ['c6a5', 'b7a8', 'd8a8'] }, { score: 4, pv: ['b7c6'] })).toBe('After dxe4, White answers Qxc6+ and you lose a knight for a pawn. The right move wins the queen for a rook.');
    expect(why(at('vplGf'), 'Rxd7', { score: 5, pv: ['e6d7', 'e8e1', 'd1e1'] }, { score: -5, pv: ['c2c1q'] })).toMatch(/^After Rxd7, Black answers c1=Q and gets a new queen\. /);
  });

  it('warns of a checkmate against you and of stalemate', () => {
    const fools = [new Chess('rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2').fen(), ['e2e4']];
    expect(why(fools, 'g4', { score: -0.5, pv: ['e2e4'] }, { score: -100, mate: 1, pv: ['d8h4'] })).toBe('g4 lets Black give checkmate with Qh4#. The right move avoids that.');
    expect(why(['7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', ['f1f8']], 'Qf7')).toBe('Qf7 is stalemate: Black is not in check but has no legal move, so the game is a draw. There is a checkmate in one move here. Look at every check.');
  });

  it('without the engine still says what to look for, and never names the move', () => {
    for (const p of all) {
      const g = new Chess(p.fen);
      g.move(parts(p.moves[0]));
      const answer = new Chess(g.fen()).move(parts(p.moves[1])).san;
      const wrong = g.moves().find((m) => m !== answer && !/[#+]/.test(m));
      if (!wrong) continue;
      const text = why([g.fen(), p.moves.slice(1)], wrong);
      expect(text.split(/[ .,]/), p.id).not.toContain(answer);
      expect(text, p.id).toMatch(/^(There is a|The right move wins|The right move gets|Another move)|stalemate|draw/);
      expect(text, p.id).not.toMatch(/undefined|null| {2}/);
    }
  });
});

it('every opening can be named in "From a Lichess game that began with ..."', () => {
  for (const u of PATH) expect(u.began, u.id).toMatch(/^(the|a|1\.)/);
});
