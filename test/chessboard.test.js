// @vitest-environment jsdom
// @vitest-environment-options { "pretendToBeVisual": true }
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { Chessground } from '../src/chessboard.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const AFTER = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR';
const mark = (orig, text) => ({ orig, label: { text, fill: '#15781B' } });
const settle = () => new Promise((r) => { setTimeout(r, 200); });

describe('a board that is turned while a redraw is waiting', () => {
  const turn = async (before, after, animated) => {
    const host = document.createElement('div');
    document.body.append(host);
    const cg = Chessground(host, { orientation: 'black', fen: AFTER, animation: { enabled: animated, duration: 80 }, drawable: { autoShapes: before } });
    await settle();
    cg.cancelMove(); // leaves a redraw waiting
    cg.set({ orientation: 'white', fen: START, drawable: { autoShapes: after } });
    await settle();
    return [...host.querySelectorAll('.cg-custom-svgs text')].map((e) => e.textContent);
  };
  for (const animated of [true, false]) {
    it(`loses the old marks (${animated ? 'moving' : 'still'} pieces)`, async () => { expect(await turn([mark('e5', '✓')], [], animated)).toEqual([]); });
    it(`shows the new marks (${animated ? 'moving' : 'still'} pieces)`, async () => { expect(await turn([], [mark('e4', '?')], animated)).toEqual(['?']); });
  }
});

it('every board of the app is made by chessboard.js', () => {
  const files = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.js') && f !== 'chessboard.js');
  expect(files.filter((f) => /from 'chessground'/.test(readFileSync(`src/${f}`, 'utf8')))).toEqual([]);
});
