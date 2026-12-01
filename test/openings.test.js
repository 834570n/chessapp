import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { openingAt } from '../src/openings.js';
import { parseGame, mainline } from '../src/pgn.js';

const index = JSON.parse(readFileSync('public/data/openings.json', 'utf8'));
const line = (moves) => mainline(parseGame(`${moves} *`).root);

describe('openingAt', () => {
  it('names a position that is in the dataset', () => {
    const nodes = line('1. e4 c5');
    expect(openingAt(index, nodes)).toEqual({ eco: 'B20', name: 'Sicilian Defense', exact: true });
  });

  it('falls back to the last named position on the way there', () => {
    const nodes = line('1. e4 c5 2. a3 a6 3. h3');
    expect(openingAt(index, nodes)).toMatchObject({ name: expect.stringMatching(/^Sicilian Defense/), exact: false });
  });

  it('finds a name reached by transposition', () => {
    // Queen's Gambit Declined reached via 1.c4 e6 2.d4 d5.
    const nodes = line('1. c4 e6 2. d4 d5');
    expect(openingAt(index, nodes).name).toMatch(/Queen's Gambit Declined/);
  });

  it('gives nothing for the starting position', () => {
    expect(openingAt(index, line(''))).toBeNull();
  });
});
