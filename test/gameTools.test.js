import { describe, it, expect } from 'vitest';
import { Chess } from 'chess.js';
import { positionAt, taken, withTry, leavesAt, moveName } from '../src/gameTools.js';

const GAME = ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qxg2', 'Bxg2'];

describe('pieces taken', () => {
  it('lists what each side took, pawns first, and who is ahead', () => {
    expect(taken(positionAt(GAME))).toEqual({ white: ['pawn', 'queen'], black: ['pawn', 'pawn'], lead: 8 });
  });
  it('follows the position you look at', () => {
    expect(taken(positionAt(GAME, 3))).toEqual({ white: ['pawn'], black: [], lead: 1 });
    expect(taken(positionAt(GAME, 0))).toEqual({ white: [], black: [], lead: 0 });
  });
  it('counts a pawn taken in passing, and a promotion', () => {
    expect(taken(positionAt(['e4', 'a6', 'e5', 'd5', 'exd6'])).white).toEqual(['pawn']);
    const c = new Chess('7k/P7/8/8/8/8/8/K7 w - - 0 1');
    c.move('a8=Q+');
    expect(taken(c)).toEqual({ white: [], black: [], lead: 9 });
  });
});

describe('trying out moves', () => {
  it('replaces what came after, and never touches the game', () => {
    const game = ['e4', 'e5', 'Nf3'];
    expect(withTry(game, 2, 'Bc4')).toEqual({ line: ['e4', 'e5', 'Bc4'], at: 3 });
    expect(withTry(game, 3, 'Nc6')).toEqual({ line: ['e4', 'e5', 'Nf3', 'Nc6'], at: 4 });
    expect(game).toEqual(['e4', 'e5', 'Nf3']);
  });
  it('keeps the rest when the move is the one already there', () => {
    expect(withTry(['e4', 'e5', 'Nf3'], 1, 'e5')).toEqual({ line: ['e4', 'e5', 'Nf3'], at: 2 });
  });
  it('knows where the tries begin', () => {
    expect(leavesAt(['e4', 'e5', 'Bc4'], ['e4', 'e5', 'Nf3'])).toBe(2);
    expect(leavesAt(['e4', 'e5', 'Nf3'], ['e4', 'e5'])).toBe(2);
    expect(leavesAt(['e4'], ['e4', 'e5'])).toBe(1);
  });
  it('names a move with its number', () => {
    expect([moveName(GAME, 1), moveName(GAME, 4)]).toEqual(['1. e4', '2… Qxd5']);
  });
});
