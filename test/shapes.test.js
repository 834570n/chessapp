import { describe, it, expect } from 'vitest';
import { parseGame, toPgn } from '../src/pgn.js';

describe('arrows and highlights in comments', () => {
  it('reads arrows and squares out of a comment', () => {
    const { root } = parseGame('1. e4 { [%cal Gd2d4,Rd8h4] [%csl Yd5] Aim for d4. } *');
    const e4 = root.children[0];
    expect(e4.comment).toBe('Aim for d4.');
    expect(e4.shapes).toEqual([
      { orig: 'd2', dest: 'd4', brush: 'green' },
      { orig: 'd8', dest: 'h4', brush: 'red' },
      { orig: 'd5', brush: 'yellow' },
    ]);
  });

  it('reads shapes from a comment that has no text', () => {
    const { root } = parseGame('1. e4 { [%csl Be4] } *');
    expect(root.children[0].comment).toBe('');
    expect(root.children[0].shapes).toEqual([{ orig: 'e4', brush: 'blue' }]);
  });

  it('leaves clock and eval tags out of the comment text', () => {
    const { root } = parseGame('1. e4 { [%clk 0:09:58] [%eval 0.3] Good. } *');
    expect(root.children[0].comment).toBe('Good.');
  });

  it('writes shapes back so they survive a round trip', () => {
    const { root } = parseGame('{ [%csl Gd4] Start } 1. e4 { [%cal Gg1f3] Next Nf3. } *');
    const again = parseGame(toPgn({}, root)).root;
    expect(again.shapes).toEqual([{ orig: 'd4', brush: 'green' }]);
    expect(again.comment).toBe('Start');
    expect(again.children[0].shapes).toEqual([{ orig: 'g1', dest: 'f3', brush: 'green' }]);
    expect(again.children[0].comment).toBe('Next Nf3.');
  });

  it('gives every node an empty shape list by default', () => {
    expect(parseGame('1. e4 *').root.children[0].shapes).toEqual([]);
  });
});

describe('comments at the start of a variation', () => {
  it('belong to the first move of the variation, not the move before it', () => {
    const { root } = parseGame('1. e4 e5 ( { The Sicilian: } 1... c5 2. Nf3 ) 2. Nf3 *');
    const e4 = root.children[0];
    expect(e4.comment).toBe('');
    const c5 = e4.children.find((c) => c.san === 'c5');
    expect(c5.preComment).toBe('The Sicilian:');
  });

  it('survive a round trip', () => {
    const { root } = parseGame('1. e4 e5 ( { The Sicilian: } 1... c5 ) *');
    const pgn = toPgn({}, root);
    expect(pgn).toContain('({ The Sicilian: } 1... c5)');
    const again = parseGame(pgn).root;
    expect(again.children[0].children[1].preComment).toBe('The Sicilian:');
  });
});

describe('clock and eval tags', () => {
  it('are kept through a save', () => {
    const { root } = parseGame('1. e4 { [%clk 0:09:58] [%eval 0.3] Good. } *');
    const again = parseGame(toPgn({}, root)).root;
    expect(again.children[0].comment).toBe('Good.');
    expect(toPgn({}, again)).toContain('[%clk 0:09:58]');
    expect(toPgn({}, again)).toContain('[%eval 0.3]');
  });
});
