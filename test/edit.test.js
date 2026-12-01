import { describe, it, expect } from 'vitest';
import { parseGame, toPgn, mainline, deleteNode, promoteVariation, makeMainline, toggleNag, mergeLine, findByFen, START_FEN } from '../src/pgn.js';

// Compact dump: mainline first child, variations in brackets.
function dump(root) {
  const out = [];
  const walk = (n) => {
    n.children.forEach((c, i) => {
      if (i > 0) out.push('[');
      out.push(c.san);
      if (i > 0) { walk(c); out.push(']'); }
    });
    if (n.children[0]) walk(n.children[0]);
  };
  walk(root);
  return out.join(' ');
}
const tree = (pgn) => parseGame(`${pgn} *`).root;
const find = (root, sans) => {
  let n = root;
  for (const s of sans) n = n.children.find((c) => c.san === s);
  return n;
};

describe('deleteNode', () => {
  it('removes a move and everything after it', () => {
    const r = tree('1. e4 e5 (1... c5 2. Nf3) 2. Nf3 Nc6');
    const parent = deleteNode(find(r, ['e4', 'e5', 'Nf3']));
    expect(dump(r)).toBe('e4 e5 [ c5 Nf3 ]');
    expect(parent.san).toBe('e5');
  });

  it('removes a whole variation', () => {
    const r = tree('1. e4 e5 (1... c5 2. Nf3) 2. Nf3');
    deleteNode(find(r, ['e4', 'c5']));
    expect(dump(r)).toBe('e4 e5 Nf3');
  });

  it('refuses to delete the starting position', () => {
    const r = tree('1. e4');
    expect(deleteNode(r)).toBeNull();
    expect(dump(r)).toBe('e4');
  });
});

describe('promoteVariation', () => {
  it('moves a variation one place up', () => {
    const r = tree('1. e4 e5 (1... c5) (1... e6)');
    promoteVariation(find(r, ['e4', 'e6']));
    expect(r.children[0].children.map((c) => c.san)).toEqual(['e5', 'e6', 'c5']);
  });

  it('leaves the main move where it is', () => {
    const r = tree('1. e4 e5 (1... c5)');
    expect(promoteVariation(find(r, ['e4', 'e5']))).toBe(false);
    expect(dump(r)).toBe('e4 e5 [ c5 ]');
  });
});

describe('makeMainline', () => {
  it('makes a deep variation the main line all the way up', () => {
    const r = tree('1. e4 e5 (1... c5 2. Nf3 (2. c3 d5) d6) 2. Nf3');
    makeMainline(find(r, ['e4', 'c5', 'c3', 'd5']));
    expect(mainline(r).slice(1).map((n) => n.san)).toEqual(['e4', 'c5', 'c3', 'd5']);
  });

  it('survives a round trip through PGN', () => {
    const r = tree('1. e4 e5 (1... c5 2. Nf3) 2. Nf3');
    makeMainline(find(r, ['e4', 'c5', 'Nf3']));
    expect(toPgn({}, r)).toContain('1. e4 c5 (1... e5 2. Nf3) 2. Nf3');
  });
});

describe('toggleNag', () => {
  it('adds a move mark and replaces the previous one', () => {
    const r = tree('1. e4');
    const e4 = r.children[0];
    toggleNag(e4, 1);
    toggleNag(e4, 5);
    expect(e4.nags).toEqual([5]);
  });

  it('removes a mark when toggled twice', () => {
    const e4 = tree('1. e4').children[0];
    toggleNag(e4, 3);
    toggleNag(e4, 3);
    expect(e4.nags).toEqual([]);
  });

  it('keeps position judgements alongside the move mark', () => {
    const e4 = tree('1. e4').children[0];
    toggleNag(e4, 14); // +=
    toggleNag(e4, 1);  // !
    expect(e4.nags.sort((a, b) => a - b)).toEqual([1, 14]);
  });
});

describe('mergeLine', () => {
  it('adds a new line as a variation, reusing moves already there', () => {
    const r = tree('1. e4 e5 2. Nf3');
    const line = tree('1. e4 c5 2. Nf3 d6');
    const end = mergeLine(r, line);
    expect(dump(r)).toBe('e4 e5 [ c5 Nf3 d6 ] Nf3');
    expect(end.san).toBe('d6');
  });

  it('carries comments over to new moves only', () => {
    const r = tree('1. e4 { mine } e5');
    const line = parseGame('1. e4 { theirs } c5 { new idea } *').root;
    mergeLine(r, line);
    expect(r.children[0].comment).toBe('mine');
    expect(find(r, ['e4', 'c5']).comment).toBe('new idea');
  });

  it('attaches a line that starts from a later position', () => {
    const r = tree('1. e4 e5 2. Nf3 Nc6');
    const start = find(r, ['e4', 'e5', 'Nf3']).fen;
    const line = parseGame(`[SetUp "1"]\n[FEN "${start}"]\n\n2... Nf6 3. Nxe5 *`).root;
    mergeLine(r, line);
    expect(dump(r)).toBe('e4 e5 Nf3 Nc6 [ Nf6 Nxe5 ]');
  });

  it('returns null when the line never meets the chapter', () => {
    const r = tree('1. e4 e5');
    const line = parseGame('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 *').root;
    expect(mergeLine(r, line)).toBeNull();
  });
});

describe('toPgn and NAGs', () => {
  it('keeps position judgements such as $14 when saving', () => {
    const r = parseGame('1. e4 $14 e5 2. Nf3! $16 *').root;
    const again = parseGame(toPgn({}, r)).root;
    expect(mainline(again).slice(1).map((n) => n.nags)).toEqual([[14], [], [1, 16]]);
  });
});

describe('findByFen', () => {
  it('finds a position reached by a different move order', () => {
    const r = tree('1. d4 d5 2. Nf3 Nf6');
    const other = mainline(tree('1. Nf3 Nf6 2. d4 d5')).at(-1);
    expect(findByFen(r, other.fen).san).toBe('Nf6');
  });

  it('finds the start', () => {
    expect(findByFen(tree('1. e4'), START_FEN).ply).toBe(0);
  });
});
