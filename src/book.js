// The opening book: a table for each opening, set out like the printed manuals (one column per
// line, one row per move, the verdict at the foot), and the list of every named line.
// public/data/book.json is built by scripts/book/build-book.mjs.
import { sansOf } from './bookChapters.js';

export const file = (name) => {
  let promise = null;
  return () => {
    if (!promise) promise = fetch(`data/${name}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch((e) => { promise = null; throw e; });
    return promise;
  };
};
const bookFile = file('book');
// Extras for a table: the moves masters play from each position, and games to play through.
export const loadTree = file('book-tree');
export const loadGames = file('book-games');

let read = null;
export async function loadBook() {
  try { read ||= readBook(await bookFile()); } catch (e) { throw new Error('The opening tables could not be loaded. Open the app online once, then try again.'); }
  return read;
}

// From the compact file to { chapters: Map(id -> { columns, named, keys }), named, evals }, where
// a line is { sans, name, idea, cp } and evals maps the moves so far to White's score. `keys` are
// the positions to know, as lines with drawings (`shapes`).
export function readBook(data) {
  const chapters = new Map();
  const evals = new Map();
  const all = [];
  for (const [id, c] of Object.entries(data)) {
    const columns = c.columns.map(([moves, name, idea, scores]) => {
      const sans = moves.split(' ');
      sans.forEach((_, i) => evals.set(sans.slice(0, i + 1).join(' '), scores[i]));
      return { chapter: id, sans, name, idea, cp: scores.at(-1) };
    });
    const named = c.named.map(([eco, name, moves, cp]) => {
      evals.set(moves, cp);
      return { chapter: id, eco, name, sans: moves.split(' '), cp };
    });
    const keys = (c.keys || []).map(([moves, name, idea, shapes, cp]) => {
      evals.set(moves, cp);
      return { chapter: id, key: true, sans: moves.split(' '), name, idea, cp, shapes: shapes.split(',').map(shape) };
    });
    all.push(...named);
    chapters.set(id, { columns, named, keys });
  }
  return { chapters, named: all, evals };
}

// "Gc4f7" is a green arrow and "Yf7" a yellow square.
const BRUSH = { G: 'green', R: 'red', B: 'blue', Y: 'yellow' };
const shape = (t) => ({ brush: BRUSH[t[0]], orig: t.slice(1, 3), ...(t.length > 3 ? { dest: t.slice(3) } : {}) });

// The games of each line of an opening, as lines to play through:
// [[{ sans, white, black, event, year, result, until }]], where `until` is the last move of the
// table's line the game has in common.
export function gamesFor(data, id) {
  return (data.lines[id] || []).map((list) => list.map(([game, until]) => {
    const [white, black, event, site, year, result, moves] = data.games[game];
    return { game, sans: moves.split(' '), white: person(white), black: person(black), event: [event, site].filter((x, i, a) => x && a.indexOf(x) === i).join(', '), year, result, until };
  }));
}
// "Karpov, Anatoly" -> "Karpov"
const person = (name) => name.split(',')[0].trim();

export const scoreAt = (book, sans) => book.evals.get(sans.join(' ')) ?? null;

// Who stands better, in the signs chess books use and in words. `cp` is in hundredths of a
// pawn from White's side. White starts about 0.3 ahead and keeps
// that much in any sound opening, so anything under 0.5 counts as equal.
const STEPS = [
  [180, ['+−', 'is winning'], ['−+', 'is winning']],
  [90, ['±', 'is clearly better'], ['∓', 'is clearly better']],
  [50, ['⩲', 'is slightly better'], ['⩱', 'is slightly better']],
];
export function verdict(cp) {
  if (cp === null || cp === undefined) return null;
  const side = cp > 0 ? 'white' : 'black';
  const size = Math.abs(cp);
  const step = STEPS.find(([min]) => size >= min);
  if (!step) return { side: 'equal', sign: '=', text: 'About equal', score: scoreText(cp) };
  const [sign, words] = step[side === 'white' ? 1 : 2];
  const who = side === 'white' ? 'White' : 'Black';
  return { side, sign, text: size > 9000 ? `${who} mates` : `${who} ${words}`, score: scoreText(cp) };
}
function scoreText(cp) {
  if (Math.abs(cp) > 9000) return cp > 0 ? '#' : '-#';
  const s = (cp / 100).toFixed(1);
  return cp > 0 && s !== '0.0' ? `+${s}` : s === '-0.0' ? '0.0' : s;
}

// Lays the lines out as a table: the moves every line shares, then a row per move number. A
// cell's `same` marks moves the column to its left has too.
export function layout(columns) {
  const first = columns[0].sans;
  let shared = 0;
  while (shared < first.length && columns.every((c) => c.sans[shared] === first[shared])) shared++;
  if (columns.length === 1) shared = Math.min(shared, first.length - 1);
  const longest = Math.max(...columns.map((c) => c.sans.length));
  const agrees = columns.map((c, i) => {
    if (!i) return shared;
    let n = 0;
    while (n < c.sans.length && c.sans[n] === columns[i - 1].sans[n]) n++;
    return n;
  });
  const rows = [];
  for (let move = Math.floor(shared / 2); move * 2 < longest; move++) {
    rows.push({
      number: move + 1,
      cells: columns.map((c, i) => [0, 1].map((side) => {
        const at = move * 2 + side;
        return at < c.sans.length ? { san: c.sans[at], ply: at + 1, same: at < agrees[i] } : null;
      })),
    });
  }
  return { shared, rows };
}

// "1.e4 e5 2.Nf3"; `from` skips that many moves and starts "2…Nc6" when Black is to play.
export function notation(sans, from = 0) {
  return sans.slice(from).map((san, i) => {
    const ply = from + i;
    if (ply % 2 === 0) return `${ply / 2 + 1}.${san}`;
    return i === 0 ? `${(ply + 1) / 2}…${san}` : san;
  }).join(' ');
}

// Lines whose name, ECO code or moves match. Typed moves match every line that starts with them.
export function searchLines(lines, query) {
  const q = query.trim();
  if (!q) return [];
  const typed = sansOf(q.replace(/[!?]/g, ''));
  const bare = (s) => s.replace(/[+#]/g, '');
  if (typed.every((t) => /^([NBRQK][a-h]?[1-8]?x?[a-h][1-8]|([a-h]x)?[a-h][1-8](=[NBRQ])?|O-O(-O)?)[+#]?$/.test(t))) {
    return lines.filter((l) => typed.every((t, i) => l.sans[i] && bare(l.sans[i]) === bare(t)));
  }
  // The dataset spells names the American way; accept both.
  const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f']/g, '').replace(/defence/g, 'defense');
  const words = plain(q).split(/\s+/);
  const phrase = words.join(' ');
  // Names, or parts of a name, that begin with what was typed come first.
  const rank = (l) => { const name = plain(l.name); return name.startsWith(phrase) ? 0 : /[:,] /.test(name) && name.split(/[:,] /).some((x) => x.startsWith(phrase)) ? 1 : 2; };
  return lines.filter((l) => { const text = plain(`${l.eco || ''} ${l.name}`); return words.every((w) => text.includes(w)); })
    .map((l) => [rank(l), l]).sort((a, b) => a[0] - b[0]).map(([, l]) => l);
}
