import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseGame, parsePgnFile, splitGames, toPgn, fenKey, mainline, START_FEN, treeFromMoves } from '../src/pgn.js';

// A readable dump of a tree: every move with its comment and NAGs, variations in brackets.
function dump(node) {
  const out = [];
  const walk = (n) => {
    n.children.forEach((c, i) => {
      if (i > 0) out.push('[');
      out.push(`${c.san}${c.nags.length ? `$${c.nags.join(',')}` : ''}${c.comment ? `{${c.comment}}` : ''}`);
      if (i > 0) { walk(c); out.push(']'); }
    });
    if (n.children[0]) walk(n.children[0]);
  };
  if (node.comment) out.push(`{${node.comment}}`);
  walk(node);
  return out.join(' ');
}

describe('parseGame', () => {
  it('reads variations, comments and NAGs', () => {
    const { root, errors } = parseGame('{ intro } 1. e4 e5 (1... c5 { Sicilian } 2. Nf3) 2. Nf3!? $14 Nc6 *');
    expect(errors).toEqual([]);
    expect(dump(root)).toBe('{intro} e4 e5 [ c5{Sicilian} Nf3 ] Nf3$5,14 Nc6');
  });

  it('turns move suffixes into NAGs', () => {
    const { root } = parseGame('1. e4! e5? 2. Qh5?! Nc6!! 3. Bc4!? Nf6?? *');
    expect(mainline(root).slice(1).map((n) => n.nags[0])).toEqual([1, 2, 6, 3, 5, 4]);
  });

  it('stops a branch at an illegal move but keeps the rest of the game', () => {
    const { root, errors } = parseGame('1. e4 e5 (1... Ke3 2. d4) 2. Nf3 *');
    expect(errors).toHaveLength(1);
    expect(dump(root)).toBe('e4 e5 Nf3');
  });

  it('starts from a FEN when SetUp is given', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    const { root } = parseGame(`[SetUp "1"]\n[FEN "${fen}"]\n\n1. e4 *`);
    expect(root.fen).toBe(fen);
    expect(root.children[0].san).toBe('e4');
  });

  it('reads tag values with escaped quotes', () => {
    const { headers } = parseGame('[Event "The \\"Immortal\\" Game"]\n\n1. e4 *');
    expect(headers.Event).toBe('The "Immortal" Game');
  });
});

describe('splitGames', () => {
  it('splits a file into games at each tag block', () => {
    const text = '[Event "A"]\n\n1. e4 *\n\n[Event "B"]\n[White "x"]\n\n1. d4 *\n[Event "C"]\n1. c4 *\n';
    expect(splitGames(text).map((g) => g.match(/Event "(\w)"/)[1])).toEqual(['A', 'B', 'C']);
  });
});

describe('toPgn', () => {
  it('round-trips variations, comments and NAGs', () => {
    const src = '{ intro } 1. e4 e5 (1... c5 { Sicilian } 2. Nf3 (2. c3 d5) 2... d6) 2. Nf3 $1 { develop } Nc6 3. Bb5 *';
    const { headers, root } = parseGame(`[Event "X"]\n\n${src}`);
    const again = parseGame(toPgn(headers, root));
    expect(dump(again.root)).toBe(dump(root));
    expect(again.headers.Event).toBe('X');
  });

  it('numbers a Black move that starts a variation', () => {
    const { headers, root } = parseGame('1. e4 e5 (1... c5) 2. Nf3 *');
    expect(toPgn(headers, root)).toContain('(1... c5)');
  });

  it('keeps a comment that contains a closing brace parseable', () => {
    const { root } = parseGame('1. e4 *');
    root.children[0].comment = 'odd } brace';
    const again = parseGame(toPgn({}, root));
    expect(again.root.children[0].comment).toBe('odd ) brace');
    expect(again.errors).toEqual([]);
  });

  it('round-trips every bundled file', () => {
    for (const f of ['repertoire_white', 'repertoire_black', 'plans', 'gm_starter']) {
      for (const g of parsePgnFile(readFileSync(`public/data/${f}.pgn`, 'utf8'))) {
        expect(g.errors, `${f}: ${g.headers.Event}`).toEqual([]);
        expect(dump(parseGame(toPgn(g.headers, g.root)).root), `${f}: ${g.headers.Event}`).toBe(dump(g.root));
      }
    }
  });
});

describe('fenKey', () => {
  it('ignores the move counters', () => {
    expect(fenKey(START_FEN)).toBe(fenKey(START_FEN.replace(' 0 1', ' 7 30')));
  });
});

describe('treeFromMoves', () => {
  it('builds a single line', () => {
    expect(dump(treeFromMoves(['e4', 'e5', 'Nf3']))).toBe('e4 e5 Nf3');
  });
});
