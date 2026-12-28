// Reads the lines the lessons teach from their two source files, in teaching order.
import { buildGuides, GUIDES } from '../src/guides.js';
import { parsePgnFile, mainline, fenKey, START_FEN } from '../src/pgn.js';
import { textHash } from '../src/repertoire.js';
import { unitOf } from '../src/path.js';
import { GROUPS, positionId } from '../src/lineFormat.js';

export const sourceOf = (read) => textHash(read('guides') + read('lines'));

// The Caro-Kann as Black is for reading: the repertoire answers 1.e4 with 1...e5.
const READING_ONLY = ['carokann'];
const taught = (l) => l.drill && l.group !== 'Model games';
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// read(name) gives the text of public/data/<name>.pgn. A line is {id, unit, side, guide, section,
// name, group, summary, steps}, a step {san, uci, fen, ply, mine, before, text, shapes, mark}.
export function readCourse(read) {
  const guides = buildGuides(read('guides')).filter((g) => !READING_ONLY.includes(g.id));
  const raw = guides.flatMap((g) => g.lines.filter(taught).map((l) => ({ ...l, side: g.side, guide: g.id, steps: l.steps.slice(1) })));
  for (const { headers, root } of parsePgnFile(read('lines'))) {
    const side = headers.Orientation;
    raw.push({
      side, name: headers.Line, group: headers.Group, summary: headers.Summary, section: headers.Section,
      guide: GUIDES.find((g) => g.side === side && g.id === headers.Guide)?.id || null,
      steps: mainline(root).slice(1).map((n) => ({ san: n.san, uci: n.uci, fen: n.fen, ply: n.ply, nags: n.nags, text: n.comment, shapes: n.shapes })),
    });
  }
  // A line without a note at a position borrows the first one written for the same side.
  const shared = { white: new Map(), black: new Map() };
  for (const l of raw) for (const s of l.steps) if (s.text && !shared[l.side].has(fenKey(s.fen))) shared[l.side].set(fenKey(s.fen), s);
  const lines = raw.map((l) => {
    const steps = l.steps.map((s, i) => {
      const note = s.text ? s : shared[l.side].get(fenKey(s.fen)) || s;
      const mark = s.nags.includes(4) ? '??' : s.nags.includes(2) ? '?' : '';
      return { ...s, text: note.text, shapes: note.shapes, mark, mine: (s.ply % 2 === 1) === (l.side === 'white'), before: positionId(i ? l.steps[i - 1].fen : START_FEN) };
    });
    // Nothing is asked after your last move, so a line ends there.
    while (!steps.at(-1).mine) steps.pop();
    return { ...l, steps, unit: unitOf(l.side, l.section).id, id: `${l.guide || 'more'}:${slug(l.name)}` };
  });
  // A line that another one contains teaches nothing of its own. If it comes from a guide, the first
  // line that goes on from it takes its name and place in the order.
  const moves = (l) => `${l.unit} ${l.steps.map((s) => s.uci).join(' ')} `;
  const whole = [];
  const named = new Set();
  for (const [i, l] of lines.entries()) {
    const longer = lines.filter((o, j) => j !== i && moves(o).startsWith(moves(l)) && (moves(o) !== moves(l) || j < i));
    if (!longer.length) { if (!named.has(l)) whole.push(l); continue; }
    const next = longer.find((o) => !o.guide && !named.has(o));
    if (!l.guide || !next || longer.some((o) => o.guide && !named.has(o))) continue;
    named.add(next);
    const { id, guide, name, group, summary, section } = l;
    Object.assign(next, { id, guide, name, group, summary, section });
    whole.push(next);
  }
  // The Evans Gambit is taught among the lines of the Italian, so its lines say what they are.
  for (const l of whole) if (l.guide === 'evans' && !/Evans/.test(l.name)) l.name = `Evans, ${l.name[0].toLowerCase()}${l.name.slice(1)}`;
  return whole.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group));
}
