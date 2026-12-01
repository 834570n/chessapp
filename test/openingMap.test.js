import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { SECTIONS, GROUPS, section, sectionFen, classifyTree, sectionsOnLine, ancestors } from '../src/openingMap.js';
import { parseGame, pathTo } from '../src/pgn.js';
import { openingAt } from '../src/openings.js';
import { Chess } from 'chess.js';

const names = JSON.parse(readFileSync('public/data/openings.json', 'utf8'));

// "C50, C53–C54" -> test whether "C53" is inside
function inRange(eco, spec) {
  return spec.split(',').map((x) => x.trim()).some((part) => {
    const [a, b = a] = part.split('–');
    return eco >= a && eco <= b;
  });
}

function namedAt(sec) {
  const ch = new Chess();
  const nodes = [{ fen: ch.fen() }];
  for (const san of sec.moves.replace(/\d+\.(\.\.)?/g, ' ').trim().split(/\s+/)) { ch.move(san); nodes.push({ fen: ch.fen() }); }
  return openingAt(names, nodes);
}

describe('opening map data', () => {
  it('has unique ids, known groups and existing parents', () => {
    const ids = SECTIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SECTIONS) {
      expect(GROUPS.some((g) => g.id === s.group), s.id).toBe(true);
      if (s.parent) {
        expect(section(s.parent), `${s.id} parent`).toBeTruthy();
        expect(section(s.parent).group, `${s.id} group matches parent`).toBe(s.group);
      }
    }
  });

  it('defines every section by a legal position, each one different', () => {
    const fens = SECTIONS.map((s) => sectionFen(s.id));
    expect(fens.every(Boolean)).toBe(true);
    expect(new Set(fens).size).toBe(fens.length);
  });

  it.each(SECTIONS.map((s) => [s.id, s]))('%s: the Lichess opening name agrees with its ECO range', (id, s) => {
    const o = namedAt(s);
    expect(o, `${id} has a name`).toBeTruthy();
    expect(inRange(o.eco, s.eco), `${id}: dataset says ${o.eco} ${o.name}, section says ${s.eco}`).toBe(true);
  });

  it('marks the Evans Gambit and the King\'s Indian as focus openings', () => {
    expect(section('evans').focus).toBe('white');
    expect(section('kid').focus).toBe('black');
  });

  it('knows a section\'s ancestors', () => {
    expect(ancestors('evans').map((s) => s.id)).toEqual(['italian', 'giuoco']);
  });
});

describe('classifyTree', () => {
  const tree = (pgn) => parseGame(`${pgn} *`).root;

  it('places a chapter at the deepest section all its lines share', () => {
    expect(classifyTree(tree('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4 Bxb4 (4... Bb6 5. a4) 5. c3')).id).toBe('evans');
  });

  it('does not go deeper than where the lines split', () => {
    expect(classifyTree(tree('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 (3... Nf6 4. d3) 4. c3')).id).toBe('italian');
  });

  it('uses the main line when the lines split before any section', () => {
    expect(classifyTree(tree('1. e4 e5 2. Nf3 Nf6 (2... d6 3. d4) 3. Nxe5')).id).toBe('petrov');
  });

  it('places a game by how far it follows the map', () => {
    expect(classifyTree(tree('1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2 e5 7. O-O Nc6 8. d5 Ne7')).id).toBe('kid-classical');
  });

  it('finds positions reached by another move order', () => {
    expect(classifyTree(tree('1. c4 Nf6 2. Nc3 g6 3. e4 d6 4. d4 Bg7')).id).toBe('kid');
  });

  it('returns null for a tree that reaches no section', () => {
    expect(classifyTree(tree('1. a3'))).toBeNull();
  });

  it('lists every section a game passes through', () => {
    const ids = sectionsOnLine(tree('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4')).map((s) => s.id);
    expect(ids).toEqual(['italian', 'giuoco', 'evans']);
  });
});
