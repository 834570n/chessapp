// The ladder: games against the computer that start at 500 and go up by 100 with every win.
//
// How strong an opponent plays is set by real games: 4,000 moves by Lichess players rated 600 to 2300
// were compared with the engine's view of every legal move, and WEIGHTS is the model that predicts best
// which move a player of a rating picks (README, "The ladder"). So a weak opponent sees the same good and
// bad moves as a strong one, and picks a bad one as often as people of that rating do.
//
// The setting 'ladder' holds {[rating]: {won, drawn, lost, first: time of the first win}}.
import { getSetting, setSetting } from './db.js';
import { fenKey } from './pgn.js';

export const START = 500;
export const STEP = 100;
export const TOP = 2500;
export const RUNGS = Array.from({ length: (TOP - START) / STEP + 1 }, (_, i) => START + i * STEP);

// The highest rating beaten, 0 before the first win.
export const bestBeaten = (ladder) => Math.max(0, ...Object.entries(ladder).filter(([, r]) => r.won).map(([elo]) => Number(elo)));
export const nextRung = (ladder) => Math.min(TOP, Math.max(START, bestBeaten(ladder) + STEP));
export const ladderTotals = (ladder) => Object.values(ladder).reduce((t, r) => ({ won: t.won + r.won, drawn: t.drawn + r.drawn, lost: t.lost + r.lost }), { won: 0, drawn: 0, lost: 0 });
// You start with White and change colours every game.
export const nextSide = (ladder) => { const t = ladderTotals(ladder); return (t.won + t.drawn + t.lost) % 2 ? 'black' : 'white'; };

export function withResult(ladder, elo, score, now = Date.now()) {
  const r = { won: 0, drawn: 0, lost: 0, ...ladder[elo] };
  r[score === 1 ? 'won' : score ? 'drawn' : 'lost']++;
  if (score === 1) r.first ||= now;
  return { ...ladder, [elo]: r };
}
export function mergeLadder(a = {}, b = {}) {
  const out = { ...b };
  for (const [elo, x] of Object.entries(a)) {
    const y = b[elo];
    if (!y) { out[elo] = x; continue; }
    const first = Math.min(x.first || Infinity, y.first || Infinity);
    out[elo] = { won: Math.max(x.won, y.won), drawn: Math.max(x.drawn, y.drawn), lost: Math.max(x.lost, y.lost), ...(first < Infinity ? { first } : {}) };
  }
  return out;
}

// ---- The opponent's move -----------------------------------------------------------------

// Pulls away from a move for each point of winning chances it loses, and towards taking back, taking and
// giving check. `more` is what changes for each 1000 rating points above 1300 on Lichess.
const WEIGHTS = { root: 0.564, loss: 0.0179, retake: 2.016, take: 1.153, check: 0.549, more: { root: 0.365, loss: -0.0042, retake: -1.155 } };
// The model's own scale for a rating, 0 being 1300 on Lichess. Lichess ratings run about 270 above Chess.com's
// at 1000 and 200 at 2000. Below 1000 the steps are wider: in test games the gaps were too small there.
export const strength = (elo) => (elo < 1000 ? -1.05 + 0.00204 * (elo - 500) : -0.03 + 0.00093 * (elo - 1000));
export const lookAhead = (elo) => (elo < 1700 ? 6 : elo < 2200 ? 8 : 10);

const winning = (cp) => 100 / (1 + Math.exp(-0.00368208 * cp));
const value = (l) => (l.mate === undefined ? Math.max(-3000, Math.min(3000, l.cp || 0)) : Math.sign(l.mate || -1) * (4000 - 20 * Math.min(40, Math.abs(l.mate))));
const files = 'abcdefgh';

// In the first moves almost nothing loses, so people go by habit: the centre, pieces out, castling.
function habit(uci, piece) {
  const file = files.indexOf(uci[0]);
  if (piece === 'p') return file > 2 && file < 5 ? 1.5 : file === 2 ? 0.8 : file === 0 || file === 7 ? -1.5 : -0.3;
  if (piece === 'n') return 'cf'.includes(uci[2]) ? 1.2 : -0.5;
  if (piece === 'b') return 0.8;
  if (piece === 'k') return Math.abs(file - files.indexOf(uci[2])) === 2 ? 2 : -3;
  return -1.5;
}

// The chance of each move of `chess` (a chess.js game), from the engine's `lines` for all its legal moves:
// [{uci, p}]. `seen`: how often each position came up in the game.
export function moveChances(lines, chess, z, seen = new Map()) {
  const w = Object.fromEntries(['root', 'loss', 'retake'].map((k) => [k, WEIGHTS[k] + WEIGHTS.more[k] * z]));
  const legal = new Map(chess.moves({ verbose: true }).map((m) => [m.from + m.to + (m.promotion || ''), m]));
  const options = lines.filter((l) => legal.has(l.pv?.[0])).map((l) => ({ uci: l.pv[0], move: legal.get(l.pv[0]), v: value(l) }));
  if (!options.length) return [];
  const best = Math.max(...options.map((o) => o.v));
  const last = chess.history({ verbose: true }).at(-1);
  const early = chess.moveNumber() <= 8;
  const decided = winning(best) > 92 || winning(best) < 8;
  for (const o of options) {
    let loss = Math.max(0, winning(best) - winning(o.v));
    // Once a game is decided, chances hardly change any more: count what a move gives away as in an even
    // position, where a pawn is worth some nine points, or a queen up it would wander about.
    if (decided) loss = Math.max(loss, 9 * (best - o.v) / 100);
    if (best > 50 && seen.get(fenKey(o.move.after)) > 0) loss += 25;
    o.score = -w.root * Math.sqrt(loss) - Math.max(0, w.loss) * loss
      + (o.move.captured && last?.captured && last.to === o.move.to ? Math.max(0, w.retake) : 0)
      + (o.move.captured ? WEIGHTS.take : 0) + (/[+#]/.test(o.move.san) ? WEIGHTS.check : 0)
      + (early ? habit(o.uci, o.move.piece) : 0);
  }
  const top = Math.max(...options.map((o) => o.score));
  const total = options.reduce((n, o) => n + Math.exp(o.score - top), 0);
  return options.map((o) => ({ uci: o.uci, p: Math.exp(o.score - top) / total }));
}

function draw(items, weight, random) {
  let r = random() * items.reduce((n, x) => n + weight(x), 0);
  for (const x of items) { r -= weight(x); if (r <= 0) return x; }
  return items.at(-1);
}

const STRAY = 0.12; // how often the opponent leaves your lines for a move of its own
// The opponent's next move, as uci. book: what opponents play in your lines (practice.js, opponentBook);
// analyse(fen, {depth, multipv}) gives engine lines.
export async function ladderMove({ chess, elo, book, analyse, z = strength(elo), random = Math.random }) {
  const known = book?.get(fenKey(chess.fen())) || [];
  if (known.length && random() >= STRAY) return draw(known, (m) => m.weight, random).uci;
  const legal = chess.moves({ verbose: true });
  const uci = (m) => m.from + m.to + (m.promotion || '');
  if (legal.length === 1) return uci(legal[0]);
  const seen = new Map();
  for (const m of chess.history({ verbose: true })) seen.set(fenKey(m.after), (seen.get(fenKey(m.after)) || 0) + 1);
  const chances = moveChances(await analyse(chess.fen(), { depth: lookAhead(elo), multipv: legal.length }), chess, z, seen);
  return chances.length ? draw(chances, (c) => c.p, random).uci : uci(legal[0]);
}

// ---- With the database ------------------------------------------------------------------

export const loadLadder = () => getSetting('ladder', {});
export async function saveLadderResult(elo, score, now = Date.now()) {
  const next = withResult(await loadLadder(), elo, score, now);
  await setSetting('ladder', next);
  return next;
}
