import { describe, it, expect } from 'vitest';
import { buildFen, possibleCastling } from '../src/positionEditor.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';

describe('possibleCastling', () => {
  it('allows all four from the starting setup', () => {
    expect(possibleCastling(START)).toBe('KQkq');
  });

  it('drops rights whose king or rook has left its square', () => {
    expect(possibleCastling('r3k3/8/8/8/8/8/8/4K2R')).toBe('Kq');
  });
});

describe('buildFen', () => {
  it('builds a full FEN with side to move and castling', () => {
    expect(buildFen(START, 'w', 'KQkq')).toBe(`${START} w KQkq - 0 1`);
  });

  it('keeps only castling rights the position allows', () => {
    expect(buildFen('4k3/8/8/8/8/8/8/R3K2R', 'b', 'KQkq')).toBe('4k3/8/8/8/8/8/8/R3K2R b KQ - 0 1');
  });

  it('writes - when nobody can castle', () => {
    expect(buildFen('4k3/8/8/8/8/8/4P3/4K3', 'w', '')).toBe('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
  });

  it('rejects a position without both kings', () => {
    expect(() => buildFen('8/8/8/8/8/8/4P3/4K3', 'w', '')).toThrow(/king/i);
  });

  it('rejects pawns on the first or last rank', () => {
    expect(() => buildFen('4k2P/8/8/8/8/8/8/4K3', 'w', '')).toThrow(/pawn/i);
  });

  it('rejects a side to move that could capture the enemy king', () => {
    expect(() => buildFen('4k3/8/8/8/8/8/8/4K2R', 'w', '').toString()).not.toThrow();
    expect(() => buildFen('4k2R/8/8/8/8/8/8/4K3', 'w', '')).toThrow(/check/i);
  });
});
