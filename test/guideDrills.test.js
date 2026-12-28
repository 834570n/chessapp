import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildGuides } from '../src/guides.js';
import { canDrill, guideNotes } from '../src/guideDrills.js';
import { fenKey } from '../src/pgn.js';

const guides = buildGuides(readFileSync('public/data/guides.pgn', 'utf8'));
const guide = (id) => guides.find((g) => g.id === id);

describe('canDrill', () => {
  it('leaves out model games and lines that show your own mistake', () => {
    const skipped = guides.flatMap((g) => g.lines.filter((l) => !canDrill(l)).map((l) => l.name));
    expect(skipped).toContain('Trap to avoid: 3...Nd4 and the free pawn');
    expect(skipped).toContain('Trap: smothered mate on move 6');
    expect(skipped.some((n) => /Carlsen/.test(n))).toBe(true);
    expect(skipped).not.toContain('The slow Italian: 3...Nf6 4.d3 Be7');
  });
});

describe('guideNotes', () => {
  it('finds the explanation of a position', () => {
    const notes = guideNotes(guides);
    const g = guide('italian');
    const step = g.lines[0].steps.find((s) => s.key);
    expect(notes.get(fenKey(step.fen)).text).toBeTruthy();
    expect(notes.get(fenKey(step.fen)).shapes.length).toBeGreaterThan(0);
  });

  it('prefers the guide being drilled, then guides for the side you play', () => {
    const bc4 = guide('italian').lines[0].steps[5];
    const text = (opts) => guideNotes(guides, opts).get(fenKey(bc4.fen)).text;
    expect(text({ side: 'white', first: 'italian' })).toBe(bc4.text);
    expect(text({ side: 'black' })).toBe(guide('italianblack').lines[0].steps[5].text);
  });
});
