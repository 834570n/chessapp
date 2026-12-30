import { describe, expect, it } from 'vitest';
import { withoutArrows, withoutMoves } from '../src/spoilers.js';

describe('explanations do not give away the next moves', () => {
  it('drops the sentences that name one', () => {
    const text = 'Your knight stands well in the middle. Next: castle and Nc3. You have more space.';
    const left = 'Your knight stands well in the middle. You have more space.';
    expect(withoutMoves(text, ['Nc3'])).toBe(left);
    expect(withoutMoves(text, ['O-O'])).toBe(left);
    expect(withoutMoves('Supports e5, so that ...Be6 can come next.', ['Be6'])).toBe('');
    expect(withoutMoves('It wins time. The bishop goes to g5 next.', ['Bg5+'])).toBe('It wins time.');
  });
  it('keeps the rest', () => {
    expect(withoutMoves('White takes with Nxe5. Now e5 is free.', ['e4', 'Bc4'])).toBe('White takes with Nxe5. Now e5 is free.');
    expect(withoutMoves('Nxe5 wins a pawn.', ['e5'])).toBe('Nxe5 wins a pawn.');
    expect(withoutMoves('Good.', [])).toBe('Good.');
    expect(withoutMoves(undefined, ['e4'])).toBe('');
  });
  it('drops the arrows of those moves only', () => {
    const shapes = [{ orig: 'b1', dest: 'c3' }, { orig: 'c4', dest: 'f7' }, { orig: 'b1' }];
    expect(withoutArrows(shapes, ['b1c3'])).toEqual(shapes.slice(1));
  });
});
