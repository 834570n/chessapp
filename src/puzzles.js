// Puzzles: positions from real games where one side has a winning move. They come from the
// Lichess puzzle database (public/data/puzzles.json, built by scripts/build-puzzles.mjs) and follow
// your level. A puzzle you miss comes back on the drills' schedule until you solve it.
//
// Your progress is the setting 'puzzleState': {rating, start, count, at, solved: {[id]: when},
// cards: {[id]: schedule},
// history: {[day]: rating}}. Only missed puzzles have a schedule.
import { dayKey, schedule } from './srs.js';
import { getSetting, setSetting } from './db.js';

export const START_RATING = 900;
const EASIER = 150; // puzzles this far below your rating are solved about seven times in ten
const RETIRED = 3; // a missed puzzle solved this often in a row does not come back

// What a puzzle trains, the most telling first: a puzzle is named after the first that fits.
export const THEMES = [
  { id: 'smotheredMate', name: 'Smothered mate', text: 'A knight gives checkmate to a king boxed in by its own pieces.' },
  { id: 'backRankMate', name: 'Back-rank mate', text: 'A rook or queen checks on the last rank, and the king’s own pawns block its way out.' },
  { id: 'mateIn1', name: 'Mate in 1', text: 'One move ends the game. Look at every check first.' },
  { id: 'mateIn2', name: 'Mate in 2', text: 'A forcing move leaves only one or two replies, and then it is checkmate.' },
  { id: 'mateIn3', name: 'Mate in 3', text: 'Each check leaves the king fewer squares, until there are none.' },
  { id: 'doubleCheck', name: 'Double check', text: 'Two pieces give check at once, so the king has to move.' },
  { id: 'discoveredAttack', name: 'Discovered attack', text: 'One piece moves away and opens the line of the piece behind it, so two threats come at once.' },
  { id: 'fork', name: 'Fork', text: 'One piece attacks two things at once, and only one can be saved.' },
  { id: 'pin', name: 'Pin', text: 'A piece can’t move, or shouldn’t, because something more valuable stands behind it.' },
  { id: 'skewer', name: 'Skewer', text: 'The valuable piece in front has to move, and the one behind it falls.' },
  { id: 'trappedPiece', name: 'Trapped piece', text: 'A piece has no safe square left, so it can be won.' },
  { id: 'capturingDefender', name: 'Remove the defender', text: 'Take the piece that protects something, and then take what it protected.' },
  { id: 'deflection', name: 'Deflection', text: 'A defender is forced away from the thing it has to guard.' },
  { id: 'attraction', name: 'Attraction', text: 'A sacrifice pulls the king or a piece to a square where it can be hit.' },
  { id: 'hangingPiece', name: 'Free piece', text: 'A piece stands unprotected, or not protected enough. Check for these on every move, on both sides.' },
  { id: 'promotion', name: 'Promotion', text: 'A pawn reaches the last rank, or the threat of it wins something.' },
  { id: 'defensiveMove', name: 'Defence', text: 'Only one move keeps everything together. Ask what the threat is, then stop it.' },
  { id: 'sacrifice', name: 'Sacrifice', text: 'Give something up now to win more a few moves later.' },
  { id: 'kingsideAttack', name: 'Attack on the king', text: 'Several pieces work together against the castled king.' },
  { id: 'advantage', name: 'Win material', text: 'Look at checks, captures and threats, in that order.' },
];
export const theme = (id) => THEMES.find((t) => t.id === id) || THEMES.at(-1);

let loaded = null;
export function loadPuzzles() {
  loaded ||= fetch('data/puzzles.json', { cache: 'no-cache' })
    .then((r) => { if (!r.ok) throw new Error(`Could not load the puzzles (${r.status})`); return r.json(); })
    .then(unpack)
    .catch((e) => { loaded = null; throw e; });
  return loaded;
}

// The file's rows as puzzles: {id, rating, fen, moves, themes, unit}. `fen` is the position before
// the opponent's last move, which is moves[0]; your moves are moves[1], moves[3] and so on. `unit`
// is the opening of the learning path the game came from, if you would play the solving side.
export function unpack({ themes, units, puzzles }) {
  return puzzles.map(([id, rating, fen, moves, t, u]) => ({ id, rating, fen, moves: moves.split(' '), themes: t.map((i) => themes[i]), unit: u < 0 ? null : units[u] }));
}

export const solver = (p) => (p.fen.split(' ')[1] === 'w' ? 'black' : 'white');
export const mainTheme = (p) => theme(THEMES.find((t) => p.themes.includes(t.id))?.id);

export const newState = () => ({ rating: START_RATING, start: START_RATING, count: 0, at: 0, solved: {}, cards: {}, history: {} });
export const dueCards = (state, now = Date.now()) => Object.entries(state.cards).filter(([, c]) => c.due <= now).sort((a, b) => a[1].due - b[1].due).map(([id]) => id);

// Pure. The next `n` puzzles: missed ones that are due (at most half, so there is always something
// new), then new ones at your level, half of them from `units`. `only` narrows the choice:
// {unit} or {theme}.
export function pickPuzzles(all, state, { n = 8, units = [], only = null, now = Date.now(), random = Math.random } = {}) {
  const fits = (p) => !only || (only.unit ? p.unit === only.unit : p.themes.includes(only.theme));
  const byId = new Map(all.map((p) => [p.id, p]));
  const out = dueCards(state, now).map((id) => byId.get(id)).filter((p) => p && fits(p)).slice(0, only ? n : Math.floor(n / 2));
  const target = state.rating - EASIER;
  const fresh = all.filter((p) => fits(p) && !(p.id in state.solved) && !(p.id in state.cards))
    .map((p) => ({ p, far: Math.abs(p.rating - target) + random() * 160 })).sort((a, b) => a.far - b.far).map((x) => x.p);
  const mine = new Set(units);
  // Puzzles of the wanted kind first, and never the same idea twice in a row where it can be helped.
  const take = (wanted) => {
    const last = out.length ? mainTheme(out.at(-1)).id : null;
    const pool = fresh.slice(0, 400);
    const at = [(p) => wanted(p) && mainTheme(p).id !== last, wanted, () => true].map((f) => pool.findIndex(f)).find((i) => i >= 0);
    return at === undefined ? null : fresh.splice(at, 1)[0];
  };
  for (let i = 0; out.length < n; i++) {
    const p = take(!only && mine.size ? (x) => mine.has(x.unit) === (i % 2 === 0) : () => true);
    if (!p) break;
    out.push(p);
  }
  return out;
}

// Pure. The state after a puzzle, `right` meaning at the first try and without help. Only the first
// meeting with a puzzle moves your rating.
export function afterPuzzle(state, p, right, now = Date.now()) {
  const next = { ...state, at: now, solved: { ...state.solved }, cards: { ...state.cards } };
  const card = state.cards[p.id];
  if (!card && !(p.id in state.solved)) {
    const expected = 1 / (1 + 10 ** ((p.rating - state.rating) / 400));
    const step = state.count < 10 ? 60 : state.count < 30 ? 32 : 16;
    next.rating = Math.round(state.rating + step * ((right ? 1 : 0) - expected));
    next.count = state.count + 1;
    next.history = { ...state.history, [dayKey(now)]: next.rating };
    if (next.count === 10) next.start = next.rating; // by now it says something about you
  }
  if (right && !card) { next.solved[p.id] = now; return next; }
  const { due, interval, ease, reps, lapses, lastReview } = schedule(card || { due: 0, interval: 0, ease: 2.5, reps: 0, lapses: 0, seen: false }, right ? 'good' : 'again');
  if (right && reps >= RETIRED) { delete next.cards[p.id]; next.solved[p.id] = now; } else next.cards[p.id] = { due, interval, ease, reps, lapses, lastReview, seen: true };
  return next;
}

// The progress of two devices: everything solved on either, each missed puzzle's last answer, and
// the rating of the one used last.
export function mergePuzzles(a, b) {
  if (!a || !b) return a || b;
  const [older, newer] = (a.at || 0) >= (b.at || 0) ? [b, a] : [a, b];
  const solved = { ...older.solved, ...newer.solved };
  const cards = { ...older.cards };
  for (const [id, c] of Object.entries(newer.cards)) if (!cards[id] || c.lastReview >= cards[id].lastReview) cards[id] = c;
  for (const [id, c] of Object.entries(cards)) {
    if (!(id in solved)) continue;
    if (solved[id] >= c.lastReview) delete cards[id]; else delete solved[id];
  }
  return { ...newer, count: Math.max(a.count, b.count), solved, cards, history: { ...older.history, ...newer.history } };
}

// ---- With the database ------------------------------------------------------------------

export const loadState = async () => ({ ...newState(), ...await getSetting('puzzleState', {}) });

export async function savePuzzle(p, right) {
  const next = afterPuzzle(await loadState(), p, right);
  await setSetting('puzzleState', next);
  return next;
}
