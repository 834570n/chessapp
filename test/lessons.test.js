// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Chess } from 'chess.js';
import { LESSONS, nextLesson } from '../src/lessons.js';
import { stepPosition, judge } from '../src/views/lesson.js';
import { TERMS, splitTerms } from '../src/glossary.js';

const legal = (fen, san) => { try { new Chess(fen).move(san); return true; } catch (e) { return false; } };

describe('the fundamentals course', () => {
  it('has only legal positions, moves and drawings', () => {
    for (const l of LESSONS) for (const [i, s] of l.steps.entries()) {
      const where = `${l.id} step ${i + 1}`;
      const { fen } = stepPosition(s);
      const turn = fen.split(' ')[1] === 'w' ? 'white' : 'black';
      for (const san of [...(s.answers || []), ...Object.keys(s.wrong || {})]) expect(legal(fen, san), `${where}: ${san}`).toBe(true);
      if (s.answers) { expect(s.side || 'white', where).toBe(turn); expect(s.good && s.hint, where).toBeTruthy(); }
      if (s.options) { expect(s.options.filter((o) => o.ok).length, where).toBe(1); expect(s.options.every((o) => o.why), where).toBe(true); }
      expect(!!s.text !== !!s.ask, where).toBe(true);
      for (const [a, b] of s.shapes || []) expect(`${a}${b || a}`, where).toMatch(/^([a-h][1-8]){2}$/);
    }
  });

  it('judges moves', () => {
    const step = LESSONS.find((l) => l.id === 'castle').steps.find((s) => s.answers?.includes('Nc6+'));
    expect(judge(step, 'Nc6+').ok).toBe(true);
    expect(judge(step, 'Ng6+').text).toMatch(/rook/);
    expect(judge(step, 'a3').text).toMatch(/isn’t the move/);
  });

  it('goes on with the first unfinished lesson', () => {
    expect(nextLesson({}).id).toBe('centre');
    expect(nextLesson({ centre: 1, castle: 1 }).id).toBe('develop');
    expect(nextLesson(Object.fromEntries(LESSONS.map((l) => [l.id, 1])))).toBe(null);
  });
});

describe('tappable words', () => {
  it('tells the chess term from the everyday verb', () => {
    const terms = (text) => splitTerms(text).filter((x) => x.term).map((x) => x.word);
    expect(terms('Attacking twice with the same piece usually breaks the rules.')).toEqual([]);
    expect(terms('This breaks up Black’s centre. The break with d4 comes later.')).toEqual(['break']);
  });

  it('marks each term once and leaves the text as it was', () => {
    const text = 'A pin: the pinned knight can’t move. That gains a tempo. Spinning is no pin.';
    const parts = splitTerms(text);
    expect(parts.filter((p) => p.term).map((p) => p.word)).toEqual(['pin', 'tempo']);
    expect(parts.map((p) => p.word || p).join('')).toBe(text);
  });

  it('shows legal example positions', () => {
    for (const t of TERMS.filter((x) => x.moves)) expect(() => stepPosition(t), t.words[0]).not.toThrow();
  });
});
