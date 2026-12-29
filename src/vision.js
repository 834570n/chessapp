// Visualization training, towards playing blindfold: short exercises that each grow with you.
// The rules, without the screen (views/vision.js). What they are based on is in the README.
//
// Your progress is the setting 'visionState': {at, levels: {[exercise]: {level, run, misses}},
// best: {white, black}, colourMs, weak: {[side + square]: weight}, blind: {games, peeks}}.
import { Chess } from 'chess.js';
import { getSetting, setSetting } from './db.js';

export const EXERCISES = [
  { id: 'squares', name: 'Find the square', about: '30 seconds on a board without letters or numbers, seen from White or Black.', max: 1, rounds: 1 },
  { id: 'colours', name: 'Light or dark?', about: 'Ten squares by name, with no board. Later also diagonals.', max: 2, rounds: 1 },
  { id: 'follow', name: 'Follow the moves', about: 'Read the moves of an opening, move the pieces in your head, then say where they are.', max: 10, rounds: 4, start: 2 },
  { id: 'memory', name: 'Remember the position', about: 'Look at part of a real position, then put the pieces back.', max: 26, rounds: 4 },
  { id: 'routes', name: 'Piece routes', about: 'Walk a knight or bishop across an empty board in your head.', max: 6, rounds: 5 },
];
export const exercise = (id) => EXERCISES.find((e) => e.id === id);
export const RACE_SECONDS = 30;

// What a level asks for.
export const pliesAt = (level) => 2 + 2 * level;
export const piecesAt = (level) => 2 + level;
export const lookSeconds = (pieces) => 3 + pieces;
const ROUTES = [
  { piece: 'n', moves: 2 }, { piece: 'b', moves: 2 }, { piece: 'n', moves: 3 },
  { piece: 'n', moves: 3, guard: true }, { piece: 'n', moves: 4 }, { piece: 'n', moves: 4, guard: true },
];
export const routeRule = (level) => ROUTES[Math.min(level, ROUTES.length) - 1];

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export function levelText(state, id) {
  const { level } = levelOf(state, id);
  if (id === 'squares') return `Best: ${state.best.white} as White, ${state.best.black} as Black`;
  if (id === 'colours') return `${level > 1 ? 'Squares and diagonals' : 'Squares'}${state.colourMs ? `, ${(state.colourMs / 1000).toFixed(1)} s each at best` : ''}`;
  if (id === 'follow') return `${count(pliesAt(level) / 2, 'move')} by each side`;
  if (id === 'memory') return count(piecesAt(level), 'piece');
  const r = routeRule(level);
  return `A ${r.piece === 'n' ? 'knight' : 'bishop'} in ${r.moves} moves${r.guard ? ', past an enemy piece' : ''}`;
}

// ---- Squares -----------------------------------------------------------------------------

export const SQUARES = [...'abcdefgh'].flatMap((f) => [...'12345678'].map((r) => f + r));
const xy = (sq) => [sq.charCodeAt(0) - 97, Number(sq[1]) - 1];
const at = (x, y) => (x >= 0 && x < 8 && y >= 0 && y < 8 ? 'abcdefgh'[x] + (y + 1) : null);
export const isLight = (sq) => { const [x, y] = xy(sq); return (x + y) % 2 === 1; };
export const onDiagonal = (a, b) => { const [p, q] = [xy(a), xy(b)]; return a !== b && Math.abs(p[0] - q[0]) === Math.abs(p[1] - q[1]); };
const any = (list, random) => list[Math.floor(random() * list.length)];

// The next square to find. One in three is a square you were slow or wrong on.
export function nextSquare(weak, side, last, random = Math.random) {
  const hard = SQUARES.filter((s) => weak[side + s] > 0 && s !== last);
  return any(hard.length && random() < 1 / 3 ? hard : SQUARES.filter((s) => s !== last), random);
}
export function noteSquare(weak, side, sq, good) {
  const key = side + sq;
  const n = Math.min(4, Math.max(0, (weak[key] || 0) + (good ? -1 : 2)));
  const next = { ...weak, [key]: n };
  if (!n) delete next[key];
  return next;
}

// Ten questions without a board: {ask, options, answer}.
export function colourQuestions(level, random = Math.random) {
  const used = new Set();
  return Array.from({ length: 10 }, (_, i) => {
    if (level > 1 && i % 2) {
      const from = any(SQUARES, random);
      const yes = random() < 0.5;
      // Not on it, but close enough to have to look: of the same colour.
      const to = any(SQUARES.filter((s) => s !== from && onDiagonal(from, s) === yes && isLight(s) === isLight(from) && Math.abs(xy(s)[0] - xy(from)[0]) > 1), random);
      return { ask: `${from} – ${to}`, text: 'On one diagonal?', options: ['No', 'Yes'], answer: yes ? 'Yes' : 'No' };
    }
    let sq;
    do sq = any(SQUARES, random); while (used.has(sq));
    used.add(sq);
    return { ask: sq, text: 'Which colour?', options: ['Dark', 'Light'], answer: isLight(sq) ? 'Light' : 'Dark' };
  });
}

// ---- Following moves -----------------------------------------------------------------------

const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const pieceName = ({ type, color }) => `${color === 'w' ? 'white' : 'black'} ${NAMES[type]}`;

// Every piece still on the board after these moves, with the square it started on.
export function trackPieces(sans) {
  const ch = new Chess();
  const now = new Map(ch.board().flat().filter(Boolean).map((p) => [p.square, { type: p.type, color: p.color, from: p.square }]));
  const slide = (a, b) => { const p = now.get(a); now.delete(a); now.set(b, p); };
  for (const san of sans) {
    const m = ch.move(san);
    if (m.isEnPassant()) now.delete(m.to[0] + m.from[1]);
    slide(m.from, m.to);
    if (m.promotion) now.set(m.to, { ...now.get(m.to), type: m.promotion });
    const rank = m.from[1];
    if (m.isKingsideCastle()) slide(`h${rank}`, `f${rank}`);
    if (m.isQueensideCastle()) slide(`a${rank}`, `d${rank}`);
  }
  return { fen: ch.fen(), chess: ch, pieces: [...now].map(([square, p]) => ({ ...p, square })) };
}

const shuffle = (list, random) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Questions about the position after `sans`: {kind: 'where', text, square}, {kind: 'what', text,
// options, answer, square} or {kind: 'take', the same}.
export function followQuestions(sans, { n = 2, random = Math.random } = {}) {
  const { chess, pieces } = trackPieces(sans);
  const moved = pieces.filter((p) => p.square !== p.from);
  // Pieces say more than pawns.
  const order = [...shuffle(moved.filter((p) => p.type !== 'p'), random), ...shuffle(moved.filter((p) => p.type === 'p'), random)];
  const target = order[0];
  const out = [{ kind: 'where', square: target.square, text: ['k', 'q'].includes(target.type) ? `Where is the ${pieceName(target)}?` : `Where is the ${NAMES[target.type]} from ${target.from}?` }];
  // A square something came from or went to, but not the one just asked for.
  const what = () => {
    const touched = new Set([...moved.map((p) => p.square), ...moved.map((p) => p.from)]);
    touched.delete(target.square);
    const square = any([...touched], random);
    const here = pieces.find((p) => p.square === square);
    const answer = here ? pieceName(here) : 'nothing';
    const others = shuffle([...new Set(['nothing', ...moved.map(pieceName), 'white pawn', 'black pawn', 'white knight', 'black knight'])].filter((x) => x !== answer), random);
    return { kind: 'what', square, text: `What is on ${square}?`, options: shuffle([answer, ...others.slice(0, 3)], random), answer };
  };
  const take = () => {
    const me = chess.turn();
    const hit = new Set(chess.moves({ verbose: true }).filter((m) => m.captured).map((m) => m.to));
    const enemies = pieces.filter((p) => p.color !== me && p.type !== 'k');
    const yes = random() < 0.5;
    // For a no, a piece that has moved: the others are safe at a glance.
    const pool = [enemies.filter((p) => hit.has(p.square) === yes && (yes || p.square !== p.from)), enemies.filter((p) => hit.has(p.square) && p.square !== target.square)].find((l) => l.length);
    if (!pool) return null;
    const p = any(pool, random);
    return { kind: 'take', square: p.square, text: `${me === 'w' ? 'White' : 'Black'} to move. Can ${me === 'w' ? 'White' : 'Black'} take on ${p.square}?`, options: ['No', 'Yes'], answer: hit.has(p.square) ? 'Yes' : 'No' };
  };
  while (out.length < n) out.push((sans.length >= 6 && random() < 0.4 && !out.some((q) => q.kind === 'take') && take()) || what());
  return out;
}

// A line to follow for `plies` moves or one more, so that it stops where you are to move:
// {line, sans, next}, where `next` is your move there if you have learned it. Half the time it is
// a line you know, when there are any. Openings share their first moves, so while `lines` has only a
// few different starts of that length, the lines of `more` are used too.
export function pickLine(lines, plies, { used = new Set(), more = [], random = Math.random } = {}) {
  const cut = (l) => plies + (l.side === 'black' ? 1 : 0);
  const known = (l) => l.own.find((o) => o.at === cut(l) && o.card?.seen);
  const start = (l) => l.sans.slice(0, cut(l)).join(' ');
  const enough = (list) => list.filter((l) => !l.start && l.sans.length > cut(l));
  const own = enough(lines);
  const long = new Set(own.map(start)).size >= 6 ? own : [...own, ...enough(more)];
  const fresh = long.filter((l) => !used.has(start(l)));
  const pool = fresh.length ? fresh : long;
  const mine = pool.filter(known);
  const line = any(mine.length && random() < 0.5 ? mine : pool, random);
  if (!line) return null;
  const sans = line.sans.slice(0, cut(line));
  used.add(sans.join(' '));
  return { line, sans, next: known(line) || null };
}

// "Knight F 3", "bishop takes F 7, check": a move as the phone should say it.
export function spoken(san) {
  const end = san.endsWith('#') ? ', checkmate' : san.endsWith('+') ? ', check' : '';
  const m = san.replace(/[+#?!]/g, '');
  if (m.startsWith('O-O')) return `castles ${m === 'O-O' ? 'kingside' : 'queenside'}${end}`;
  const words = [...m].map((c) => ({ N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king', x: 'takes', '=': 'becomes' }[c] || c.toUpperCase()));
  return words.join(' ') + end;
}

// ---- Remembering a position -------------------------------------------------------------------

const AREAS = [[4, 4], [5, 4], [4, 5], [8, 3], [8, 4], [4, 8], [8, 5], [5, 8], [8, 6], [8, 8]];
const HOME = new Map(new Chess().board().flat().filter(Boolean).map((p) => [p.square, p.type + p.color]));

// Part of a real position with exactly `n` pieces, as {pieces, side}: masters remember positions as
// such groups. At least two of them are not where they started, or there is nothing to remember.
export function memoryTask(lines, n, random = Math.random) {
  let best = null;
  for (let i = 0; i < 400; i++) {
    const line = any(lines, random);
    if (line.start) continue;
    const end = Math.min(line.sans.length, 8 + Math.floor(random() * 14));
    const all = trackPieces(line.sans.slice(0, end)).pieces;
    for (const [w, d] of shuffle(AREAS, random)) {
      const [x0, y0] = [Math.floor(random() * (9 - w)), Math.floor(random() * (9 - d))];
      const pieces = all.filter((p) => { const [x, y] = xy(p.square); return x >= x0 && x < x0 + w && y >= y0 && y < y0 + d; });
      const away = pieces.filter((p) => HOME.get(p.square) !== p.type + p.color).length;
      const off = Math.abs(pieces.length - n) * 10 + Math.max(0, Math.min(2, n - 1) - away);
      if (pieces.length > 1 && (!best || off < best.off)) best = { off, pieces, side: line.side };
      if (best && !best.off) return best;
    }
  }
  return best;
}
// The order in which the pieces are asked for: king and pieces first, pawns last.
export const askOrder = (pieces) => [...pieces].sort((a, b) => 'kqrbnp'.indexOf(a.type) - 'kqrbnp'.indexOf(b.type) || (a.color < b.color ? 1 : a.color > b.color ? -1 : 0));

// The board of these pieces as chessground reads it.
export function boardOf(pieces) {
  const on = new Map(pieces.map((p) => [p.square, p.color === 'w' ? p.type.toUpperCase() : p.type]));
  return [...'87654321'].map((r) => [...'abcdefgh'].map((f) => on.get(f + r) || '1').join('').replace(/1+/g, (s) => s.length)).join('/');
}

// ---- Routes --------------------------------------------------------------------------------------

const STEPS = { n: [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]], b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
STEPS.q = [...STEPS.b, ...STEPS.r];
export function reach(piece, from) {
  const [x, y] = xy(from);
  return STEPS[piece].flatMap(([dx, dy]) => {
    const out = [];
    for (let k = 1; k < (piece === 'n' ? 2 : 8); k++) { const sq = at(x + k * dx, y + k * dy); if (sq) out.push(sq); }
    return out;
  });
}
// How many moves every square is away from `from`, never landing on a square in `closed`.
export function distances(piece, from, closed = new Set()) {
  const far = new Map([[from, 0]]);
  for (const sq of far.keys()) for (const to of reach(piece, sq)) if (!far.has(to) && !closed.has(to)) far.set(to, far.get(sq) + 1);
  return far;
}
// {piece, from, to, moves, guard: {type, square} | null, closed}: `closed` holds the squares the
// enemy piece covers, and its own.
export function routeTask(level, random = Math.random) {
  const { piece, moves, guard } = routeRule(level);
  for (;;) {
    const from = any(SQUARES, random);
    const enemy = guard ? { type: any(['b', 'r', 'q'], random), square: any(SQUARES, random) } : null;
    const closed = enemy ? new Set([enemy.square, ...reach(enemy.type, enemy.square)]) : new Set();
    if (closed.has(from)) continue;
    const ends = [...distances(piece, from, closed)].filter(([, d]) => d === moves).map(([sq]) => sq);
    if (ends.length) return { piece, from, to: any(ends, random), moves, guard: enemy, closed };
  }
}
// One shortest way from `from` to the end of the task: the squares it lands on.
export function solveRoute({ piece, from, to, closed }) {
  const far = distances(piece, from, closed);
  const back = [to];
  while (far.get(back[0]) > 1) back.unshift(reach(piece, back[0]).find((sq) => far.get(sq) === far.get(back[0]) - 1));
  return back;
}

// ---- Progress --------------------------------------------------------------------------------------

export const newVision = () => ({ at: 0, levels: {}, best: { white: 0, black: 0 }, colourMs: 0, weak: {}, blind: { games: 0, peeks: null } });
export const levelOf = (state, id) => state.levels[id] || { level: exercise(id).start || 1, run: 0, misses: 0 };

// Pure. The state after a round. Three clean ones in a row go up a level, two misses in a row go
// back one: that settles where about three rounds in four succeed.
export function afterRound(state, id, clean, now = Date.now()) {
  let { level, run, misses } = levelOf(state, id);
  if (clean) { run++; misses = 0; } else { misses++; run = 0; }
  const need = exercise(id).rounds === 1 ? 2 : 3;
  if (run >= need && level < exercise(id).max) { level++; run = 0; }
  if (misses >= 2) { level = Math.max(1, level - 1); misses = 0; }
  return { ...state, at: now, levels: { ...state.levels, [id]: { level, run, misses } } };
}

// The way to a blindfold game: [{name, done}].
export function milestones(s) {
  const plies = pliesAt(levelOf(s, 'follow').level);
  return [
    { name: 'Know the board: 20 squares in 30 seconds from both sides', done: Math.min(s.best.white, s.best.black) >= 20 },
    { name: 'Follow 5 moves by each side in your head', done: plies >= 10 },
    { name: 'Remember 10 pieces', done: piecesAt(levelOf(s, 'memory').level) >= 10 },
    { name: 'Follow 9 moves by each side', done: plies >= 18 },
    { name: 'Finish a blindfold game with 5 peeks or fewer', done: s.blind.peeks !== null && s.blind.peeks <= 5 },
    { name: 'Finish a blindfold game without a peek', done: s.blind.peeks === 0 },
  ];
}

// Today's set, by the size of your training day, one entry for each round. The two things a blindfold
// game asks for, following moves and remembering positions, come every day. The basics take turns as
// the warm-up: each comes back after a few days, which keeps a skill for less time than doing all of
// them daily.
const WARM_UPS = [{ id: 'squares', side: 'white' }, { id: 'colours' }, { id: 'squares', side: 'black' }, { id: 'routes' }];
export function dailySet(size = 'normal', now = Date.now()) {
  const d = new Date(now);
  const day = Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  const [follow, memory] = { short: [1, 1], normal: [2, 1], long: [3, 2] }[size] || [2, 1];
  const times = (id, n) => Array.from({ length: n }, () => ({ id }));
  return [WARM_UPS[day % WARM_UPS.length], ...times('follow', follow), ...times('memory', memory)];
}

// The progress of two devices: the levels of the one used last, and the best of both.
export function mergeVision(a, b) {
  if (!a || !b) return a || b;
  const newer = (a.at || 0) >= (b.at || 0) ? a : b;
  const peeks = [a.blind?.peeks, b.blind?.peeks].filter((n) => Number.isFinite(n));
  const ms = [a.colourMs, b.colourMs].filter(Boolean);
  return {
    ...newer,
    best: { white: Math.max(a.best.white, b.best.white), black: Math.max(a.best.black, b.best.black) },
    colourMs: ms.length ? Math.min(...ms) : 0,
    blind: { games: Math.max(a.blind?.games || 0, b.blind?.games || 0), peeks: peeks.length ? Math.min(...peeks) : null },
  };
}

// ---- With the database --------------------------------------------------------------------------

export const loadVision = async () => ({ ...newVision(), ...await getSetting('visionState', {}) });
export async function changeVision(change) {
  const next = { ...change(await loadVision()), at: Date.now() };
  await setSetting('visionState', next);
  return next;
}
export const visionDaily = () => getSetting('visionDaily', true);

// A blindfold game was played to its end. Short ones say nothing.
export async function saveBlindGame({ moves, peeks }) {
  if (moves < 15) return;
  await changeVision((s) => ({ ...s, blind: { games: s.blind.games + 1, peeks: s.blind.peeks === null ? peeks : Math.min(s.blind.peeks, peeks) } }));
}
