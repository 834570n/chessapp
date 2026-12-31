import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { setSetting } from '../src/db.js';
import { daySteps, sizeOf } from '../src/plan.js';
import {
  SQUARES, afterRound, askOrder, boardOf, colourQuestions, dailySet, distances, followQuestions, isLight, levelOf, levelText, loadVision, memoryTask, mergeVision, milestones,
  newVision, onDiagonal, pickLine, piecesAt, pliesAt, reach, routeTask, saveBlindGame, solveRoute, spoken, trackPieces, turned,
} from '../src/vision.js';

const course = JSON.parse(readFileSync('public/data/course.json', 'utf8'));
const LINES = course.lines.map((l, i) => ({ id: l.id, side: i % 2 ? 'black' : 'white', sans: l.moves.split(' ').map((m) => m.replace(/\?+$/, '')), own: [] }));
const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

describe('squares', () => {
  it('know their colour and diagonals', () => {
    expect(['a1', 'h8', 'c5', 'd4'].some(isLight)).toBe(false);
    expect(['h1', 'a8', 'e4', 'd5'].every(isLight)).toBe(true);
    expect(SQUARES.filter(isLight)).toHaveLength(32);
    expect(['f6', 'a1', 'e4'].map(turned)).toEqual(['c3', 'h8', 'd5']);
    expect(onDiagonal('c1', 'g5')).toBe(true);
    expect(onDiagonal('c1', 'g6')).toBe(false);
  });

  it('ask ten questions with right answers', () => {
    for (const level of [1, 2]) for (const q of colourQuestions(level, dice(level + 3))) {
      const [a, b] = q.ask.split(' – ');
      expect(q.answer).toBe(b ? (onDiagonal(a, b) ? 'Yes' : 'No') : isLight(a) ? 'Light' : 'Dark');
      expect(q.options).toContain(q.answer);
    }
  });
});

describe('following moves', () => {
  it('tracks castling, en passant and promotion', () => {
    const at = (sans, square) => trackPieces(sans).pieces.find((p) => p.square === square);
    expect(at('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O'.split(' '), 'f1')).toMatchObject({ type: 'r', from: 'h1' });
    const ep = 'e4 a6 e5 d5 exd6'.split(' ');
    expect(at(ep, 'd6').from).toBe('e2');
    expect(at(ep, 'd5')).toBeUndefined();
    expect(at('e4 d5 exd5 c6 dxc6 a6 cxb7 a5 bxa8=Q'.split(' '), 'a8')).toMatchObject({ type: 'q', color: 'w', from: 'e2' });
  });

  it('asks only what is true, in every line', () => {
    LINES.forEach((l, i) => {
      const random = dice(i + 11);
      const sans = l.sans.slice(0, 4 + (i % 9));
      const { fen } = trackPieces(sans);
      const ch = new Chess(fen);
      const name = (p) => (p ? `${p.color === 'w' ? 'white' : 'black'} ${{ p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }[p.type]}` : 'nothing');
      expect(boardOf(trackPieces(sans).pieces)).toBe(fen.split(' ')[0]);
      for (const q of followQuestions(sans, { random })) {
        if (q.kind === 'where') { const p = ch.get(q.square); expect(q.text).toContain('kq'.includes(p.type) ? name(p) : name(p).slice(6)); }
        else expect(q.options).toContain(q.answer);
        if (q.kind === 'what') { expect(q.answer).toBe(name(ch.get(q.square))); expect(new Set(q.options).size).toBe(4); }
        if (q.kind === 'take') expect(q.answer).toBe(ch.moves({ verbose: true }).some((m) => m.captured && m.to === q.square) ? 'Yes' : 'No');
      }
    });
  });

  it('stops where you are to move, on another line each time', () => {
    const used = new Set();
    const picks = Array.from({ length: 12 }, (_, i) => pickLine(LINES, 8, { used, random: dice(i + 1) }));
    for (const p of picks) expect(p.sans).toHaveLength(p.line.side === 'white' ? 8 : 9);
    expect(used.size).toBe(12);
    const known = { ...LINES[0], own: [{ at: 4, card: { seen: true } }] };
    expect(pickLine([known], 4).next).toEqual(known.own[0]);
    expect(pickLine([known], 6).next).toBeNull();
    expect(pickLine([], 4)).toBeNull();
    // One opening alone starts the same every time, so others join in.
    const few = new Set();
    for (let i = 0; i < 5; i++) pickLine(LINES.slice(0, 3), 4, { used: few, more: LINES, random: dice(i + 1) });
    expect(few.size).toBe(5);
    // The longest rounds still have lines to choose from.
    expect(LINES.filter((l) => l.sans.length > pliesAt(10)).length).toBeGreaterThan(5);
  });

  it('says moves in words', () => {
    expect(spoken('Nf3')).toBe('knight F 3');
    expect(spoken('Bxf7+')).toBe('bishop takes F 7, check');
    expect(spoken('O-O')).toBe('castles kingside');
    expect(spoken('bxa8=Q')).toBe('B takes A 8 becomes queen');
  });
});

describe('positions and routes', () => {
  it('shows exactly as many pieces as the level says', () => {
    for (let level = 1; level <= 26; level += 5) for (let s = 1; s < 6; s++) {
      const { pieces } = memoryTask(LINES, piecesAt(level), dice(level * 100 + s));
      expect(pieces).toHaveLength(piecesAt(level));
      expect(askOrder(pieces)).toHaveLength(pieces.length);
    }
  });

  it('has routes that can be walked in the moves it says, and no fewer', () => {
    for (let level = 1; level <= 6; level++) for (let s = 1; s < 20; s++) {
      const t = routeTask(level, dice(level * 50 + s));
      const way = solveRoute(t);
      expect(way).toHaveLength(t.moves);
      expect(way.at(-1)).toBe(t.to);
      [t.from, ...way].slice(0, -1).forEach((sq, i) => expect(reach(t.piece, sq)).toContain(way[i]));
      expect(way.some((sq) => t.closed.has(sq))).toBe(false);
    }
    expect(distances('n', 'a1').get('b2')).toBe(4);
  });
});

describe('progress', () => {
  beforeEach(() => setSetting('visionState', {}));

  it('goes up after three clean rounds and back after two misses', () => {
    let s = newVision();
    const play = (...rounds) => { for (const r of rounds) s = afterRound(s, 'follow', r); return levelOf(s, 'follow').level; };
    expect(play(true, true)).toBe(2);
    expect(play(true)).toBe(3);
    expect(play(true, true, false, true, true)).toBe(3);
    expect(play(true)).toBe(4);
    expect(play(false, false)).toBe(3);
    expect(play(false, false, false, false, false, false)).toBe(1);
    for (let i = 0; i < 60; i++) play(true);
    expect(levelOf(s, 'follow').level).toBe(10);
    expect(levelText(s, 'follow')).toBe('11 moves by each side');
  });

  it('keeps the best of two devices and the levels of the one used last', () => {
    const a = { ...newVision(), at: 1, colourMs: 900, levels: { follow: { level: 5 } }, blind: { games: 2, peeks: 4 } };
    const b = { ...newVision(), at: 2, levels: { follow: { level: 3 } } };
    expect(mergeVision(a, b)).toMatchObject({ at: 2, colourMs: 900, levels: { follow: { level: 3 } }, blind: { games: 2, peeks: 4 } });
    expect(mergeVision(null, b)).toBe(b);
  });

  it('takes progress saved while there was a drill for finding squares', async () => {
    await setSetting('visionState', { at: 1, levels: { squares: { level: 1, run: 1, misses: 0 }, colours: { level: 2, run: 0, misses: 0 } }, best: { white: 9, black: 11 }, colourMs: 900, weak: { whitec6: 2 }, blind: { games: 0, peeks: null } });
    const s = await loadVision();
    expect(milestones(s).map((m) => m.done)).toEqual([true, false, false, false, false, false]);
    expect(mergeVision(s, newVision()).levels.colours.level).toBe(2);
  });

  it('counts blindfold games that say something', async () => {
    await saveBlindGame({ moves: 6, peeks: 0 });
    expect((await loadVision()).blind).toEqual({ games: 0, peeks: null });
    await saveBlindGame({ moves: 30, peeks: 4 });
    await saveBlindGame({ moves: 30, peeks: 9 });
    const s = await loadVision();
    expect(s.blind).toEqual({ games: 2, peeks: 4 });
    expect(milestones(s).map((m) => m.done)).toEqual([false, false, false, false, true, false]);
  });

  it('is a step of the day if you want it, with another warm-up each day', () => {
    const day = (vision, log = {}) => daySteps({ plan: { reviews: [], line: null, vision }, size: sizeOf('normal'), log, now: Date.UTC(2026, 11, 29, 12) }).find((s) => s.id === 'vision');
    expect(day(false)).toBeUndefined();
    expect(day(true).done).toBe(false);
    expect(day(true, { '2026-12-29': { vision: 1 } }).done).toBe(true);
    const at = Date.UTC(2026, 11, 29, 12);
    const days = [0, 1, 2, 3, 4].map((n) => dailySet('normal', at + n * 864e5));
    for (const d of days) expect(d.slice(1).map((r) => r.id)).toEqual(['follow', 'follow', 'memory']);
    expect(new Set(days.slice(0, 2).map((d) => d[0].id))).toEqual(new Set(['colours', 'routes']));
    expect(days[2]).toEqual(days[0]);
    expect(['short', 'long'].map((s) => dailySet(s, at).length)).toEqual([3, 6]);
  });
});
