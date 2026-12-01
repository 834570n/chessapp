import { describe, it, expect } from 'vitest';
import { findGaps } from '../src/gaps.js';
import { parseGame, fenKey } from '../src/pgn.js';

// A fake explorer: position (by move list) -> [[san, uci, games], ...]
function explorerFrom(table) {
  const byKey = new Map();
  for (const [moves, rows] of Object.entries(table)) {
    let n = parseGame(`${moves} *`).root;
    while (n.children.length) n = n.children[0];
    const total = rows.reduce((a, r) => a + r[2], 0);
    byKey.set(fenKey(n.fen), { total, moves: rows.map(([san, uci, t]) => ({ san, uci, total: t, share: t / total })) });
  }
  const calls = [];
  const lookup = async (fen) => { calls.push(fen); return byKey.get(fenKey(fen)) || { total: 0, moves: [] }; };
  lookup.calls = calls;
  return lookup;
}

describe('findGaps', () => {
  it('reports a popular opponent reply the chapter does not cover', async () => {
    const { root } = parseGame('1. e4 e5 2. Nf3 *');
    const lookup = explorerFrom({ '1. e4': [['c5', 'c7c5', 50], ['e5', 'e7e5', 40], ['e6', 'e7e6', 10]] });
    const r = await findGaps(root, 'white', lookup);
    expect(r.gaps.map((g) => [g.san, g.share])).toEqual([['c5', 0.5], ['e6', 0.1]]);
    expect(r.gaps[0].node.san).toBe('e4');
  });

  it('weights deeper gaps by how often the position is reached', async () => {
    const { root } = parseGame('1. e4 e5 (1... c5 2. Nf3 d6 3. d4) 2. Nf3 Nc6 3. Bc4 *');
    const lookup = explorerFrom({
      '1. e4': [['c5', 'c7c5', 50], ['e5', 'e7e5', 50]],
      '1. e4 c5 2. Nf3': [['d6', 'd7d6', 60], ['Nc6', 'b8c6', 40]],
      '1. e4 e5 2. Nf3': [['Nc6', 'b8c6', 80], ['d6', 'd7d6', 20]],
    });
    const r = await findGaps(root, 'white', lookup);
    expect(r.gaps.map((g) => [g.san, g.reach, g.importance])).toEqual([['Nc6', 0.5, 0.2], ['d6', 0.5, 0.1]]);
  });

  it('treats the end of a line as the end of the prep, not a gap', async () => {
    const { root } = parseGame('1. e4 e5 2. Nf3 *');
    const lookup = explorerFrom({ '1. e4 e5 2. Nf3': [['Nc6', 'b8c6', 80], ['d6', 'd7d6', 20]] });
    expect((await findGaps(root, 'white', lookup)).gaps).toEqual([]);
  });

  it('does not report a reply that another chapter covers', async () => {
    const { root } = parseGame('1. e4 e5 2. Nf3 *');
    const lookup = explorerFrom({ '1. e4': [['c5', 'c7c5', 50], ['e5', 'e7e5', 40], ['e6', 'e7e6', 10]] });
    const elsewhere = (node, uci) => uci === 'c7c5';
    const r = await findGaps(root, 'white', lookup, { coveredElsewhere: elsewhere });
    expect(r.gaps.map((g) => g.san)).toEqual(['e6']);
    expect(r.coverage).toBeCloseTo(0.9);
  });

  it('ignores moves below the minimum share', async () => {
    const { root } = parseGame('1. e4 e5 2. Nf3 *');
    const lookup = explorerFrom({ '1. e4': [['e5', 'e7e5', 97], ['a5', 'a7a5', 3]] });
    const r = await findGaps(root, 'white', lookup, { minShare: 0.05 });
    expect(r.gaps).toEqual([]);
  });

  it('skips positions with too few games to judge', async () => {
    const { root } = parseGame('1. e4 e5 2. Nf3 *');
    const lookup = explorerFrom({ '1. e4': [['e5', 'e7e5', 3], ['c5', 'c7c5', 5]] });
    expect((await findGaps(root, 'white', lookup, { minGames: 20 })).gaps).toEqual([]);
  });

  it('only asks about positions where the opponent is to move', async () => {
    const { root } = parseGame('1. e4 e5 2. Nf3 Nc6 3. Bc4 *');
    const lookup = explorerFrom({});
    await findGaps(root, 'white', lookup);
    // Black is to move after 1.e4, 2.Nf3 and 3.Bc4; 3.Bc4 ends the line, so it is not asked about.
    expect(lookup.calls).toHaveLength(2);
  });

  it('works for a Black repertoire', async () => {
    const { root } = parseGame('1. e4 c5 2. Nf3 d6 *');
    const lookup = explorerFrom({ '': [['e4', 'e2e4', 50], ['d4', 'd2d4', 50]] });
    const r = await findGaps(root, 'black', lookup);
    expect(r.gaps.map((g) => g.san)).toEqual(['d4']);
  });

  it('asks about each position once when lines transpose', async () => {
    const { root } = parseGame('1. d4 d5 (1... Nf6 2. Nf3 d5 3. c4) 2. Nf3 Nf6 3. c4 *');
    const lookup = explorerFrom({});
    await findGaps(root, 'black', lookup);
    const keys = lookup.calls.map(fenKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('estimates how many games stay in the prep', async () => {
    const { root } = parseGame('1. e4 e5 2. Nf3 *');
    const lookup = explorerFrom({ '1. e4': [['e5', 'e7e5', 70], ['c5', 'c7c5', 25], ['a5', 'a7a5', 5]] });
    const r = await findGaps(root, 'white', lookup, { minShare: 0.1 });
    // 30% of games leave via c5 or a5, even though a5 is below the reporting threshold.
    expect(r.coverage).toBeCloseTo(0.7);
  });
});
