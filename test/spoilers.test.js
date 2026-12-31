import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { withoutPlans } from '../src/spoilers.js';
import { PATH } from '../src/path.js';

const after = (moves, side = 'white') => { const g = new Chess(); const played = moves.split(' '); for (const m of played) g.move(m); return { fen: g.fen(), side, played }; };

describe('explanations do not give away moves you may be asked for', () => {
  it('in the Evans Gambit, also when the line on the board is another one', () => {
    const text = 'The Evans Gambit. White offers the b-pawn to drag the bishop off its good square. The point is time: c3 will hit the bishop, and d4 will take the centre.';
    expect(withoutPlans(text, after('e4 e5 Nf3 Nc6 Bc4 Bc5 b4'))).toBe('The Evans Gambit. White offers the b-pawn to drag the bishop off its good square.');
  });
  it('written as a move, in words, or as castling', () => {
    const at = after('e4 e5 Nf3 Nc6 Bc4 Bc5');
    for (const s of ['Next is Nc3.', 'The knight goes to c3 next.', 'Now you can castle.', 'Plan d4.', 'You take with cxd4.', 'Black waits, and you castle.', 'Black cannot stop you castling.']) expect(withoutPlans(`Good. ${s}`, at), s).toBe('Good.');
  });
  it('keeps what is on the board already', () => {
    const at = after('e4 e5 Nf3 Nc6 Bc4 Bc5');
    for (const s of ['Develops and attacks e5 at once.', 'The bishop on c4 looks at f7.', 'After Nf3 the pawn hangs.', 'Black plays ...Nf6 next.', 'Black cannot castle in time.', 'This keeps Black from castling.']) expect(withoutPlans(s, at)).toBe(s);
    expect(withoutPlans(undefined, at)).toBe('');
  });

  // Every note of every line, against your next moves in all the lines that go through its position.
  it('in any line of the lessons', () => {
    const course = JSON.parse(readFileSync('public/data/course.json', 'utf8'));
    const next = new Map(); // side and position -> your moves in the lines from there on
    const shown = [];
    for (const l of course.lines) {
      const { side } = PATH.find((u) => u.id === l.unit);
      const sans = l.moves.split(' ').map((m) => m.replace(/\?+$/, ''));
      const game = new Chess();
      sans.forEach((san, i) => {
        game.move(san);
        const fen = game.fen();
        const key = `${side} ${fen.split(' ').slice(0, 4).join(' ')}`;
        if (!next.has(key)) next.set(key, new Set());
        for (let k = i + 1; k < sans.length; k++) if ((k % 2 === 0) === (side === 'white')) next.get(key).add(sans[k].replace(/[+#]$/, ''));
        const text = l.notes[i] < 0 ? '' : course.notes[l.notes[i]][0];
        if (text) shown.push({ key, line: l.name, san, text, left: withoutPlans(text, { fen, side, played: sans.slice(0, i + 1) }), played: sans.slice(0, i + 1), fen, side });
      });
    }
    const leaks = [];
    for (const s of shown) {
      const board = new Chess(s.fen);
      for (const m of next.get(s.key)) {
        // "Black castles soon" is about the other king.
        const named = m.startsWith('O-O') ? /castl|O-O/i.test(s.left.replace(s.side === 'white' ? /\bBlack\b[^.,;:]*?castl/g : /\bWhite\b[^.,;:]*?castl/g, '')) : new RegExp(`(?<![A-Za-z0-9])${m}(?![A-Za-z0-9])`).test(s.left);
        // A square with a piece on it is no pawn move; a move written "...Nf6" is Black's.
        if (named && !(m.length === 2 && board.get(m)) && !s.played.includes(m) && !(s.side === 'white' && new RegExp(`(\\.\\.\\.|…)${m}`).test(s.left))) leaks.push(`${s.line} | ${s.san} | ${m} | ${s.left}`);
      }
    }
    if (process.env.SPOILERS) console.log(shown.length, 'notes', shown.filter((s) => !s.left).length, 'emptied', shown.filter((s) => s.left && s.left !== s.text).length, 'cut', [...new Set(shown.filter((s) => !s.left).map((s) => `${s.san}: ${s.text}`))].filter((_, i) => i % 40 === 0).join('\n'), '\nLEFT\n', [...new Set(shown.map((s) => `${s.san}: ${s.left}`))].filter((_, i) => i % 50 === 0).join('\n'));
    expect(leaks).toEqual([]);
    // What is left still has to say why your move is good: a name or half a sentence teaches nothing.
    const mine = shown.filter((s) => (s.played.length % 2 === 1) === (s.side === 'white'));
    expect(mine.length).toBeGreaterThan(4000);
    expect([...new Set(mine.filter((s) => s.left.length < 45).map((s) => `${s.line} | ${s.played.length} ${s.san} | ${s.left} | ${s.text}`))]).toEqual([]);
  });
});
