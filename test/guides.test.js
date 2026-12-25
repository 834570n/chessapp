import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildGuides, alternatives, keyPositions, linesInSection, GUIDES } from '../src/guides.js';
import { parsePgnFile, walkTree, mainline, fenKey } from '../src/pgn.js';
import { section, sectionAt } from '../src/openingMap.js';

const text = readFileSync('public/data/guides.pgn', 'utf8');
const games = parsePgnFile(text);
const guides = buildGuides(text);
const guideOf = (id) => guides.find((g) => g.id === id);
const evans = guideOf('evans');
const caro = guideOf('carokann');
const lineNamed = (g, re) => g.lines.find((l) => re.test(l.name));

describe('guide lines', () => {
  it.each(games.map((g) => [g.headers.Event, g]))('%s is legal, complete and unbranched', (_, g) => {
    expect(g.errors).toEqual([]);
    let nodes = 0;
    walkTree(g.root, () => { nodes++; });
    expect(nodes).toBe(mainline(g.root).length);
    expect(GUIDES.some((x) => x.id === g.headers.Guide)).toBe(true);
    for (const k of ['Line', 'Group', 'Summary']) expect(g.headers[k], k).toBeTruthy();
    // Filed under a section whose position the line really reaches.
    expect(section(g.headers.Section)).toBeTruthy();
    expect(mainline(g.root).some((n) => sectionAt(n.fen)?.id === g.headers.Section)).toBe(true);
  });

  it('has at least one key position with an explanation and something drawn in every line', () => {
    for (const g of guides) for (const l of g.lines) expect(l.steps.some((s) => s.key && s.text && s.shapes.length), l.name).toBe(true);
  });
});

describe('buildGuides', () => {
  it('shows an explanation in every line that reaches the position', () => {
    const at = (l) => l.steps.find((s) => s.san === 'b4' && s.ply === 7);
    expect(at(evans.lines[0]).text).toMatch(/Evans Gambit/);
    for (const l of evans.lines) expect(at(l)).toMatchObject({ key: 'The gambit: 4.b4', text: at(evans.lines[0]).text });
  });

  it('opens a line where it leaves the earlier ones', () => {
    expect(evans.lines[0].start).toBe(0);
    const panov = lineNamed(caro, /Panov Attack: 4/);
    expect(panov.steps[panov.start + 1].san).toBe('c4');
  });

  it('lists each key position once', () => {
    for (const g of guides) {
      const fens = keyPositions(g).map((k) => fenKey(k.step.fen));
      expect(new Set(fens).size).toBe(fens.length);
    }
  });
});

describe('alternatives', () => {
  it('offers the other moves covered from a position, without the current one', () => {
    const main = evans.lines[0];
    const afterC3 = main.steps.findIndex((s) => s.san === 'c3');
    expect(alternatives(evans, main, afterC3).map((a) => a.san).sort()).toEqual(['Bc5', 'Bd6', 'Be7']);
    for (const a of alternatives(evans, main, afterC3)) expect(a.line.steps[a.ply].uci).toBe(a.uci);
  });
});

describe('linesInSection', () => {
  it('includes the sections below', () => {
    expect(linesInSection(guides, 'carokann')).toHaveLength(caro.lines.length + guideOf('carowhite').lines.length);
    expect(linesInSection(guides, 'ckexchange').map((x) => x.line.section)).toContain('ckpanov');
    expect(linesInSection(guides, 'najdorf')).toEqual([]);
  });
});
