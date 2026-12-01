import { describe, it, expect } from 'vitest';
import { isPromotion } from '../src/promotion.js';

describe('isPromotion', () => {
  it('is true for a pawn reaching the last rank', () => {
    expect(isPromotion('8/4P3/8/8/8/8/8/k6K w - - 0 1', 'e7', 'e8')).toBe(true);
  });

  it('is true for a capturing promotion by Black', () => {
    expect(isPromotion('k6K/8/8/8/8/8/3p4/4R3 b - - 0 1', 'd2', 'e1')).toBe(true);
  });

  it('is false for a pawn move short of the last rank', () => {
    expect(isPromotion('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2', 'e4')).toBe(false);
  });

  it('is false for a piece other than a pawn reaching the last rank', () => {
    expect(isPromotion('8/4R3/8/8/8/8/8/k6K w - - 0 1', 'e7', 'e8')).toBe(false);
  });
});
