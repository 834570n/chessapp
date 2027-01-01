// Game review: turns the engine pass (an eval and principal variation for every position)
// into key moments with plain-language explanations: what a move allows, what it loses,
// what the better move does, and when a chance to punish the opponent was missed.
// Pure functions: worked out each time a game is opened, so better wording reaches old
// analyses without re-running the engine (only analyses that kept engine lines, version 2).
import { Chess } from 'chess.js';

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const PLURAL = { p: 'pawns', n: 'knights', b: 'bishops', r: 'rooks', q: 'queens' };
const NUM = ['', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];

// Chance of winning (0-100) for White from an eval in pawns: Lichess's model. Judging
// moves by lost winning chances rather than pawns ignores "mistakes" that turn +12 into +9.
export function winPercent(score) {
  if (score >= 50) return 100; // forced mate (stored as +/-100)
  if (score <= -50) return 0;
  const cp = Math.max(-10, Math.min(10, score)) * 100;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export function describeEval(score, side) {
  const w = side === 'white' ? winPercent(score) : 100 - winPercent(score);
  if (w >= 85) return 'winning';
  if (w >= 70) return 'clearly better';
  if (w >= 58) return 'a little better';
  if (w > 42) return 'about equal';
  if (w > 30) return 'a little worse';
  if (w > 15) return 'clearly worse';
  return 'losing';
}

// Lost winning chances (percentage points) at which a move is flagged.
const THRESHOLDS = [['blunder', 30], ['mistake', 20], ['inaccuracy', 10]];
const RANK = { good: 0, inaccuracy: 1, mistake: 2, blunder: 3 };

function severityOf(drop) {
  for (const [s, t] of THRESHOLDS) if (drop >= t) return s;
  return null;
}

const colorOf = (fen) => (fen.split(' ')[1] === 'w' ? 'white' : 'black');
const moveNo = (ply) => `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? '.' : '…'}`;

function counts(ch) {
  const c = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const row of ch.board()) for (const sq of row) if (sq && sq.type !== 'k') c[sq.color][sq.type]++;
  return c;
}

export function list(pieces) {
  const parts = Object.entries(pieces).filter(([, n]) => n > 0)
    .sort((a, b) => VAL[b[0]] - VAL[a[0]])
    .map(([t, n]) => (n === 1 ? `${t === 'q' ? 'the' : 'a'} ${NAME[t]}` : `${NUM[n] || n} ${PLURAL[t]}`));
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] || '';
}

// Play a line (UCI) from a FEN. Stops at the first illegal move. Plays `plies` moves, and
// carries on while captures are still being traded (up to 4 more) so a line isn't judged
// halfway through an exchange.
function playLine(fen, ucis, plies = 8) {
  const ch = new Chess(fen);
  const moves = [];
  for (const u of ucis) {
    if (moves.length >= plies && !(moves.at(-1).captured && moves.length < plies + 4)) break;
    try { moves.push(ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })); } catch (e) { break; }
  }
  return { ch, moves };
}

// What `side` ('w'|'b') gains and loses over a line: {won, lost, net} with piece counts
// (like for like cancelled) and net material in pawns.
export function materialSwing(fen, ucis, side) {
  const before = counts(new Chess(fen));
  const { ch, moves } = playLine(fen, ucis);
  const after = counts(ch);
  const opp = side === 'w' ? 'b' : 'w';
  const won = {}; const lost = {};
  let net = 0;
  for (const t of Object.keys(VAL)) {
    if (t === 'k') continue;
    const mine = before[side][t] - after[side][t];
    const theirs = before[opp][t] - after[opp][t];
    const d = theirs - mine;
    if (d > 0) won[t] = d; else if (d < 0) lost[t] = -d;
    net += (theirs - mine) * VAL[t];
  }
  return { won, lost, net, moves };
}

function tradeText({ won, lost, net }) {
  const w = list(won); const l = list(lost);
  // Rook for a minor piece is "the exchange".
  const minors = (o) => (o.n || 0) + (o.b || 0);
  const only = (o, keys) => Object.entries(o).every(([k, v]) => !v || keys.includes(k));
  if (lost.r === 1 && minors(won) === 1 && only(lost, ['r', 'p']) && only(won, ['n', 'b', 'p']) && !lost.p && !won.p) return { verb: 'loses', what: 'the exchange' };
  if (won.r === 1 && minors(lost) === 1 && only(won, ['r', 'p']) && only(lost, ['n', 'b', 'p']) && !lost.p && !won.p) return { verb: 'wins', what: 'the exchange' };
  if (net >= 1) return { verb: 'wins', what: l ? `${w} for ${l}` : w };
  if (net <= -1) return { verb: 'loses', what: w ? `${l} for ${w}` : l };
  return null;
}

const sanLine = (moves, max = 6) => moves.slice(0, max).map((m) => m.san).join(' ');

// The first move of a line, in words. `capture` ("takes the knight on f6") is kept apart
// from `tactic` (fork, check, promotion) so a sentence that already says what is won
// doesn't repeat it.
export function motif(fen, uci) {
  const ch = new Chess(fen);
  let mv;
  try { mv = ch.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch (e) { return null; }
  const capture = mv.captured ? `takes the ${NAME[mv.captured]} on ${mv.to}` : '';
  let tactic = '';
  // Fork: the moved piece now attacks two or more pieces that are worth more than it,
  // undefended, or the king.
  const targets = [];
  for (const row of ch.board()) {
    for (const sq of row) {
      if (!sq || sq.color === mv.color) continue;
      if (!ch.attackers(sq.square, mv.color).includes(mv.to)) continue;
      const defended = ch.attackers(sq.square, sq.color).length > 0;
      if (sq.type === 'k' || VAL[sq.type] > VAL[mv.piece] || (!defended && sq.type !== 'p')) targets.push(sq.type);
    }
  }
  if (targets.length >= 2) {
    const names = targets.sort((a, b) => (a === 'k' ? -1 : b === 'k' ? 1 : VAL[b] - VAL[a])).map((t) => NAME[t]);
    tactic = `attacks the ${names.slice(0, -1).join(', ')} and ${names.at(-1)} at once`;
  } else if (mv.promotion) tactic = `promotes to a ${NAME[mv.promotion]}`;
  else if (ch.inCheck()) tactic = 'gives check';
  const text = [capture, tactic].filter(Boolean).join(' and ');
  return { san: mv.san, capture, tactic, text, move: mv };
}

function evalShift(from, to, side) {
  const [was, is] = [describeEval(from, side), describeEval(to, side)];
  return was === is ? `it makes the position worse, though still ${is}` : `the position goes from ${was} to ${is}`;
}

// Why the played move was bad, from the engine's reply line (the PV from the position after it).
function whyBad(fenBefore, played, reply, replyMate, side, evals) {
  const s = side[0];
  const allMoves = [played.uci, ...(reply || [])];
  if (replyMate !== null && replyMate !== undefined && (replyMate > 0) === (side === 'black')) {
    const n = Math.abs(replyMate);
    const { moves } = playLine(fenBefore, allMoves, 2 * n);
    return `${played.san} allows mate in ${n}: ${sanLine(moves.slice(1), 2 * n)}.`;
  }
  if (!reply || !reply.length) return null;
  const swing = materialSwing(fenBefore, allMoves, s);
  const trade = tradeText(swing);
  const after = new Chess(fenBefore);
  after.move(played.san);
  const m = motif(after.fen(), reply[0]);
  const line = sanLine(swing.moves.slice(1));
  if (trade && trade.verb === 'loses') {
    // The piece that goes: was it simply left hanging?
    let hang = '';
    if (m && m.move.captured && m.move.captured !== 'p') {
      const defenders = after.attackers(m.move.to, s);
      if (!defenders.length) hang = ` The ${NAME[m.move.captured]} on ${m.move.to} was undefended.`;
      else if (VAL[m.move.piece] < VAL[m.move.captured]) hang = ` The ${NAME[m.move.captured]} on ${m.move.to} can be taken by a ${NAME[m.move.piece]}.`;
    }
    const how = m && m.tactic ? `: ${m.san} ${m.tactic}` : ` to ${m ? m.san : 'the reply'}`;
    return `${played.san} ${trade.verb} ${trade.what}${how} (${line}).${hang}`;
  }
  if (m && m.tactic) return `${played.san} allows ${m.san}, which ${m.text} (${line}).`;
  return `${played.san} doesn't lose material, but ${evalShift(evals[0], evals[1], side)}. The engine's best reply: ${line}.`;
}

// What a line does for `side`: "mates in 2", "wins a knight", "attacks the king and rook at once".
function lineGain(fen, pv, mate, side) {
  const { moves } = playLine(fen, pv, 6);
  if (!moves.length) return null;
  if (mate !== null && mate !== undefined && (mate > 0) === (side === 'white')) {
    const n = Math.abs(mate);
    return { first: moves[0].san, does: `mates in ${n}`, line: sanLine(playLine(fen, pv, 2 * n).moves, 2 * n) };
  }
  const swing = materialSwing(fen, pv, side[0]);
  const trade = tradeText(swing);
  const m = motif(fen, pv[0]);
  if (trade && trade.verb === 'wins') return { first: moves[0].san, does: `${m && m.tactic ? `${m.tactic} and ` : ''}wins ${trade.what}`, line: sanLine(swing.moves) };
  return { first: moves[0].san, does: m && m.text ? m.text : '', line: sanLine(moves) };
}

// What the engine's best move achieves.
function whatsBetter(fen, best, bestMate, side) {
  if (!best || !best.length) return null;
  const g = lineGain(fen, best, bestMate, side);
  if (!g) return null;
  return g.does ? `Better was ${g.first}, which ${g.does} (${g.line}).` : `Better was ${g.first} (${g.line}).`;
}

// Who played a move, for the text of a review.
export function sideName(side, myColor) {
  if (!myColor) return side === 'white' ? 'White' : 'Black';
  return side === myColor ? 'You' : 'Your opponent';
}

// Why a move in a drill is not the answer, without naming the answer. `before` and `after` are
// the engine's best lines for the positions around it: {score, pv, mate} from its analysis.
export function explainWrongMove(fen, played, before, after) {
  const side = colorOf(fen);
  const wBefore = winPercent(before.score); const wAfter = winPercent(after.score);
  const drop = side === 'white' ? wBefore - wAfter : wAfter - wBefore;
  if (drop < 5) return `${played.san} is playable, but it isn't the move in your repertoire.`;
  const afterFen = new Chess(fen);
  afterFen.move(played.san);
  if (drop < 10) return `${played.san} is a little less accurate than your move. A good reply is ${sanLine(playLine(afterFen.fen(), after.pv, 1).moves)}.`;
  const mate = after.mate === undefined || after.mate === null ? null : (afterFen.turn() === 'w' ? 1 : -1) * after.mate;
  return whyBad(fen, played, after.pv, mate, side, [before.score, after.score]);
}

// The whole game: every move whose lost winning chances cross a threshold, for both sides,
// plus good moves that punished an opponent's mistake.
// analysis: {evals[], pvs?[], mates?[]}; nodes: mainline nodes (ply 0 = start position).
// myColor is null for games between other people (masters, club): both sides are then judged
// alike and named White and Black instead of you and your opponent.
// Returns {moments: [{ply, san, side, mine, severity, drop, before, after, text, better}], flags}.
export function reviewGame(nodes, analysis, myColor = null) {
  const who = (side) => sideName(side, myColor);
  const evals = analysis.evals || [];
  const pvs = analysis.pvs || null;
  const mates = analysis.mates || [];
  const moments = [];
  let prevDrop = 0; // the previous move's lost winning chances, for its mover
  for (let i = 0; i < nodes.length - 1 && i + 1 < evals.length; i++) {
    const side = colorOf(nodes[i].fen);
    const wBefore = winPercent(evals[i]); const wAfter = winPercent(evals[i + 1]);
    const drop = side === 'white' ? wBefore - wAfter : wAfter - wBefore;
    const played = nodes[i + 1];
    const best = pvs ? pvs[i] : null;
    const isBest = best && best[0] === played.uci;
    const severity = isBest ? null : severityOf(drop);
    const base = {
      ply: i, san: `${moveNo(i)}${played.san}`, side, mine: !!myColor && side === myColor,
      drop: Math.round(drop), before: evals[i], after: evals[i + 1],
    };
    if (severity) {
      let text;
      let better = null;
      if (!pvs) {
        text = `This drops the position from ${describeEval(evals[i], side)} to ${describeEval(evals[i + 1], side)} for ${myColor ? who(side).toLowerCase() : who(side)}. Re-analyze the game to see why and what was better.`;
      } else {
        text = whyBad(nodes[i].fen, played, pvs[i + 1], mates[i + 1], side, [evals[i], evals[i + 1]])
          || `This drops the position from ${describeEval(evals[i], side)} to ${describeEval(evals[i + 1], side)}.`;
        better = whatsBetter(nodes[i].fen, best, mates[i], side);
      }
      if (prevDrop >= 20) {
        const missed = `${who(side)} missed the chance to punish ${moveNo(i - 1)}${nodes[i].san}.`;
        // When the move itself loses nothing, the missed chance is the whole story.
        text = /doesn't lose material|^This drops/.test(text) ? missed : `${missed} ${text}`;
      }
      moments.push({ ...base, severity, text, better });
    } else if (prevDrop >= 20 && drop < 5 && pvs) {
      // Found the punishment for the opponent's mistake.
      const g = lineGain(nodes[i].fen, [played.uci, ...(pvs[i + 1] || [])], mates[i], side);
      moments.push({
        ...base, severity: 'good', better: null,
        text: `${played.san} punishes the previous move${g && g.does ? `: it ${g.does} (${g.line})` : ''}.`,
      });
    }
    prevDrop = severity || drop > 0 ? drop : 0;
  }
  const flags = moments.filter((m) => (m.mine || !myColor) && RANK[m.severity] >= RANK.mistake).map((m) => ({
    ply: m.ply, side: m.side, played: nodes[m.ply + 1].san, best: pvs && pvs[m.ply] ? (playLine(nodes[m.ply].fen, pvs[m.ply], 1).moves[0] || {}).san || null : null,
    severity: m.severity, drop: m.drop,
  }));
  return { moments, flags };
}

// The moments worth stepping through: everything about your own moves, the opponent's
// mistakes and blunders (chances you had), and the move where the game left your book.
// In games between other people (`neutral`): both sides' mistakes, blunders and punishments.
export function keyMoments(moments, bookPly = null, { neutral = false } = {}) {
  const out = moments.filter((m) => m.mine || RANK[m.severity] >= RANK.mistake || (neutral && m.severity === 'good'));
  if (bookPly !== null && bookPly !== undefined && !out.some((m) => m.ply === bookPly)) out.push({ ply: bookPly, book: true });
  return out.sort((a, b) => a.ply - b.ply);
}

export const SEVERITY_LABEL = { blunder: 'Blunder', mistake: 'Mistake', inaccuracy: 'Inaccuracy', good: 'Good move' };
export const SEVERITY_MARK = { blunder: '??', mistake: '?', inaccuracy: '?!', good: '!' };
