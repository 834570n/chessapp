import { describe, expect, it } from 'vitest';
import { GUIDES } from '../src/guides.js';
import { sidesOf } from '../src/side.js';

describe('the sides you play an opening from', () => {
  it('follows your chapters', () => {
    expect(sidesOf('kid', { white: 0, black: 13 }, GUIDES)).toEqual(['black']);
    expect(sidesOf('italian', { white: 13, black: 2 }, GUIDES)).toEqual(['white', 'black']);
    expect(sidesOf('london', { white: 1, black: 0 }, GUIDES)).toEqual(['white']); // whatever the guide teaches
  });
  it('falls back on the guides, and says nothing without either', () => {
    const none = { white: 0, black: 0 };
    expect(sidesOf('evans', none, GUIDES)).toEqual(['white']);
    expect(sidesOf('sicilian', none, GUIDES)).toEqual(['white']); // the guide is filed under 2.c3
    expect(sidesOf('carokann', none, GUIDES)).toEqual(['white', 'black']);
    expect(sidesOf('bird', none, GUIDES)).toEqual([]);
  });
});
