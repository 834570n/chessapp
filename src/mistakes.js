// Mistakes from your own games as practice. A reviewed game's biggest mistakes become
// positions to solve, repeated on the drills' schedule. The position and the explanation come
// from the saved review; only the schedule is stored, under the setting 'mistakeCards'
// ({[id]: schedule}), so it follows you between devices.
import { gameNodes, startReview } from './chesscom.js';
import { reviewGame, winPercent } from './review.js';
import { fenKey } from './pgn.js';
import { schedule } from './srs.js';
import { allGames, getSetting, setSetting } from './db.js';

const PER_GAME = 3; // the biggest ones; the rest stay in the review
export const SESSION = 6;
const GOOD_ENOUGH = 10; // winning chances, in percent: a loss below this isn't even an inaccuracy
const FRESH = { due: 0, interval: 0, ease: 2.5, reps: 0, lapses: 0, seen: false };

const reviewed = (g) => g.analysis?.version === 2;

export function gameMistakes(game) {
  if (!reviewed(game) || !game.myColor) return [];
  return [...game.analysis.flags].filter((f) => f.best).sort((a, b) => b.drop - a.drop).slice(0, PER_GAME)
    .map((flag) => ({ id: `${game.id}|${flag.ply}`, game, flag }));
}

// Every mistake with its schedule, latest games first.
export function mistakeList(games, states = {}) {
  return games.flatMap(gameMistakes).map((m) => ({ ...m, key: m.id, ...FRESH, ...states[m.id] }));
}

// What to practise now: mistakes that are due, then new ones.
export function readyMistakes(list, now = Date.now()) {
  return [...list.filter((m) => m.seen && m.due <= now).sort((a, b) => a.due - b.due), ...list.filter((m) => !m.seen)];
}

// The position of a mistake and its explanation: {fen, prev, played, best, text, better}, with
// moves as {san, uci}.
export function mistakePosition({ game, flag }) {
  const nodes = gameNodes(game.pgn);
  const { moments } = reviewGame(nodes, game.analysis, game.myColor);
  const m = moments.find((x) => x.ply === flag.ply);
  const at = nodes[flag.ply];
  const next = nodes[flag.ply + 1];
  return {
    fen: at.fen, key: fenKey(at.fen), before: nodes[flag.ply - 1]?.fen || null, prev: at.uci ? { san: at.san, uci: at.uci } : null,
    played: { san: next.san, uci: next.uci }, best: { san: flag.best, uci: game.analysis.pvs[flag.ply][0] },
    text: m?.text || '', better: m?.better || '',
  };
}

// Whether another move than the engine's first choice is good too. Scores from White's side.
export function goodEnough(side, bestScore, score) {
  return (side === 'white' ? 1 : -1) * (winPercent(bestScore) - winPercent(score)) < GOOD_ENOUGH;
}

export async function loadMistakes() {
  return mistakeList(await allGames(), await getSetting('mistakeCards', {}));
}

export async function gradeMistake(m, right) {
  const { due, interval, ease, reps, lapses, seen, lastReview } = schedule(m, right ? 'good' : 'again');
  const state = { due, interval, ease, reps, lapses, seen, lastReview };
  await setSetting('mistakeCards', { ...await getSetting('mistakeCards', {}), [m.id]: state });
  return { ...m, ...state };
}

// ---- Reviewing several games in a row ----------------------------------------------------

export const BATCH = 10;
export const waitingForReview = (games) => games.filter((g) => g.source !== 'practice' && !reviewed(g));

// The batch under way, or null: {total, done, stopping, onChange}. It goes on when you leave
// the page; `onChange` belongs to the page that shows it.
let batch = null;
export const runningBatch = () => batch;

export async function reviewBatch(engine, games, { depth, onChange = null } = {}) {
  if (batch) return batch.finished;
  const b = batch = { total: games.length, done: 0, progress: 0, stopping: false, onChange };
  b.finished = (async () => {
    try {
      for (const g of games) {
        if (b.stopping) break;
        const r = startReview(engine, g, { depth });
        r.onProgress = (p) => { b.progress = p; b.onChange?.(b); };
        await r.done;
        b.done++;
        b.progress = 0;
        b.onChange?.(b);
      }
      return b.done;
    } finally { batch = null; }
  })();
  return b.finished;
}
