import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { deal, mergeBests, playable, saveScore, skipTo } from '../src/challenge.js';
import { getSetting, setSetting } from '../src/db.js';

const line = (sans, side = 'white', seen = true) => {
  const list = sans.split(' ');
  return { side, sans: list, own: list.map((_, i) => i).filter((i) => i % 2 === (side === 'white' ? 0 : 1)).map((at) => ({ at, card: { seen } })) };
};
const a = line('e4 e5 Nf3 Nc6 Bc4 Bc5 c3');
const b = line('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5');

describe('challenges', () => {
  it('use only lines you have learned', () => {
    expect(playable(new Map([['x', [a, line('e4 e5 Nf3 d6 d4', 'white', false)]], ['y', [line('e4')]]]))).toEqual([a]);
  });

  it('deal every line before any comes back, and never one twice in a row', () => {
    const c = line('e4 c5 Nf3 d6 d4');
    const cards = deal([a, b, c]);
    const seen = Array.from({ length: 60 }, () => cards.next().value);
    for (let i = 0; i < 60; i += 3) expect(new Set(seen.slice(i, i + 3)).size).toBe(3);
    for (let i = 1; i < 60; i++) expect(seen[i]).not.toBe(seen[i - 1]);
  });

  it('skip what the line shares with the one before, but leave two moves to find', () => {
    expect(skipTo(a, null)).toBe(0);
    expect(skipTo(a, line('e4 c5 Nf3 d6 d4'))).toBe(1);
    expect(skipTo(b, a)).toBe(4); // Bc4 and Ng5 are left, though the lines part only after Bc4
    expect(skipTo(a, line('e4 e5 Nf3', 'black'))).toBe(0);
  });

  it('keep the best score, on this device and between two', async () => {
    await setSetting('bests', { run: 7 }); // from a challenge that is gone
    expect(await saveScore(7)).toEqual({ best: 7, isNew: true });
    expect(await saveScore(5)).toEqual({ best: 7, isNew: false });
    expect(await getSetting('bests')).toEqual({ run: 7, race: 7 });
    expect(mergeBests({ run: 7 }, { run: 5, race: 9 })).toEqual({ run: 7, race: 9 });
  });
});
