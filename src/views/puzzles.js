// Puzzles: today's set, or as many as you like from one opening or one idea. The opponent's last
// move is played, then you find the winning moves.
import { picture } from '../art/index.js';
import { Chessground } from 'chessground';
import { Chess } from 'chess.js';
import { h, clear, remeasureOnTouch } from '../ui.js';
import { dayKey, legalDests } from '../srs.js';
import { getSetting } from '../db.js';
import { PATH, loadPath, unit as unitById } from '../path.js';
import { STAGES, loadSize, logPlan } from '../plan.js';
import { THEMES, dueCards, loadPuzzles, loadState, mainTheme, pickPuzzles, savePuzzle, solver } from '../puzzles.js';
import { nextStep } from '../nextStep.js';
import { engine } from '../engine.js';
import { whyWrong } from '../why.js';
import { isPromotion, pickPromotion } from '../promotion.js';
import { richText } from '../glossary.js';
import { Run, celebrate, moveSound, pulse, scoreRing, sound } from '../feel.js';
import '../puzzles.css';

const OWNER = 'puzzle';
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const squares = (uci) => [uci.slice(0, 2), uci.slice(2, 4)];
const parts = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
const sideName = (color) => (color === 'white' ? 'White' : 'Black');
const PIECES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

// params: {today: true} plays today's set; {unit} one opening's puzzles; {back} is the tab to
// return to.
export function puzzlesView(root, params, navigate) {
  let destroyed = false;
  let cg = null;
  let working = false;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!destroyed) fn(); }, ms); timers.add(t); };
  const stop = () => { working = false; for (const t of timers) clearTimeout(t); timers.clear(); engine.stop(OWNER); if (cg) cg.destroy(); cg = null; };
  const leave = () => navigate(params.back || 'drill', params.backTo || {});

  const load = async () => {
    const [all, state, size, path, log] = [await loadPuzzles(), await loadState(), await loadSize(), await loadPath(), await getSetting('planLog', {})];
    // Puzzles come from the openings you have started, or from the first ones of the plan.
    const own = PATH.filter((u) => path.state[u.id] && !path.state[u.id].paused).map((u) => u.id);
    return { all, state, size, units: [...new Set([...own, ...STAGES[0].steps.map((s) => s.unit)])], done: log[dayKey(Date.now())]?.puzzles || 0 };
  };

  // ---- The list of what you can practise ---------------------------------------------------

  async function home() {
    stop();
    const { all, state, size, done } = await load();
    if (destroyed) return;
    const left = Math.max(0, size.puzzles - done);
    const due = dueCards(state).length;
    const counts = (key) => { const m = new Map(); for (const p of all) for (const k of key(p)) m.set(k, (m.get(k) || 0) + 1); return m; };
    const byUnit = counts((p) => (p.unit ? [p.unit] : []));
    const byTheme = counts((p) => p.themes);
    const row = (name, sub, n, go) => h('button', { class: 'row slim path-row', onclick: go }, h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, name), h('span', { class: 'row-sub' }, sub)), h('span', { class: 'muted small' }, String(n)), h('span', { class: 'chev' }, '›'));
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: leave }, '‹ Back')),
      h('div', { class: 'card' }, h('h2', {}, 'Puzzles'),
        h('p', {}, left ? `${left} left in today’s set, half of them from your openings.` : 'Today’s set is done. More is optional.', due ? ` ${count(due, 'puzzle')} you missed ${due === 1 ? 'is' : 'are'} back for another try.` : ''),
        h('div', { class: 'stats' }, h('div', { class: 'stat' }, h('b', {}, String(state.rating)), h('span', {}, 'your puzzle rating')), h('div', { class: 'stat' }, h('b', {}, String(Object.keys(state.solved).length)), h('span', {}, 'solved')), h('div', { class: 'stat' }, h('b', {}, String(Object.keys(state.cards).length)), h('span', {}, 'to repeat'))),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn accent big', onclick: () => session() }, left ? 'Start' : 'More puzzles'))),
      h('div', { class: 'card' }, h('h2', {}, 'From your openings'), h('p', { class: 'muted small' }, 'From games that began with the opening, seen from the side you play.'),
        ...PATH.filter((u) => byUnit.get(u.id) >= 8).map((u) => row(u.name, `You play ${sideName(u.side)}`, byUnit.get(u.id), () => session({ unit: u.id })))),
      h('div', { class: 'card' }, h('h2', {}, 'By idea'), ...THEMES.filter((t) => byTheme.get(t.id) >= 8 && t.id !== 'advantage').map((t) => row(t.name, t.text, byTheme.get(t.id), () => session({ theme: t.id })))),
      h('p', { class: 'muted small' }, 'Puzzles from the Lichess puzzle database (CC0), taken from games played there.'));
    window.scrollTo(0, 0);
  }

  // ---- Solving -----------------------------------------------------------------------------

  async function session(only = null) {
    stop();
    const { all, state, size, units, done } = await load();
    if (destroyed) return;
    const n = only || done >= size.puzzles ? size.puzzles : size.puzzles - done;
    const queue = pickPuzzles(all, state, { n, units, only });
    const quit = () => (params.today || params.unit ? leave() : home());
    if (!queue.length) { await home(); return; }
    working = true;
    const total = queue.length;
    const before = state.rating;
    let right = 0;
    const streak = new Run();
    const host = h('div', { class: 'cg-board-host' });
    const info = h('div', { class: 'drill-info play-text' });
    const controls = h('div', { class: 'btnrow play-controls' });
    const place = h('span', { class: 'muted play-title' });
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: () => { stop(); quit(); } }, '‹ Back'), h('div', { class: 'spacer' }), place),
      h('div', { class: 'study-grid play-screen' }, h('div', { class: 'board-col' }, h('div', { class: 'cg-wrap-outer' }, host)), h('div', { class: 'side-col' }, info, controls)));
    window.scrollTo(0, 0);
    cg = Chessground(host, { animation: { duration: 200 }, premovable: { enabled: false }, drawable: { enabled: false }, movable: { free: false, showDests: true } });
    remeasureOnTouch(host, cg);

    const finish = async () => {
      const after = (await loadState()).rating;
      const then = params.onward ? await nextStep() : null;
      if (destroyed) return;
      working = false;
      place.textContent = '';
      const change = after - before;
      sound(right === total ? 'perfect' : 'done');
      if (right === total) celebrate();
      clear(info).append(h('div', { class: 'finish' }, scoreRing(right, total), h('div', {}, h('h2', {}, right === total ? 'All of them!' : 'Set done'), h('p', { class: 'muted' }, `${right} of ${total} solved at the first try`))),
        h('p', {}, `Your puzzle rating is ${after}${change ? ` (${change > 0 ? '+' : '−'}${Math.abs(change)})` : ''}.`),
        right < total ? h('p', { class: 'muted' }, 'The ones you missed come back in the next days.') : '', picture(right ? 'cheer' : 'idle'));
      clear(controls).append(then ? h('button', { class: 'btn accent', onclick: () => navigate('today', { go: then.id }) }, `Next: ${then.name}`) : h('button', { class: 'btn accent', onclick: () => { stop(); quit(); } }, 'Done'), h('button', { class: 'btn', onclick: () => session(only) }, 'More'));
    };

    const present = (at) => {
      if (destroyed) return;
      engine.stop(OWNER);
      const p = queue[at];
      if (!p) { finish(); return; }
      const me = solver(p);
      const again = p.id in state.cards;
      place.textContent = `Puzzle ${at + 1} of ${total}`;
      const game = new Chess(p.fen);
      let ply = 0; // moves of the solution played so far
      let clean = true;
      let hints = 0;
      let last = null;
      const heading = h('h3', { class: 'puzzle-ask' });
      const feedback = h('div', { class: 'drill-feedback', 'aria-live': 'polite' });
      clear(info).append(heading, feedback);
      info.scrollTop = 0;

      const show = (shapes = []) => {
        const turn = game.turn() === 'w' ? 'white' : 'black';
        const mine = turn === me && ply % 2 === 1 && ply < p.moves.length;
        cg.set({
          fen: game.fen(), orientation: me, turnColor: turn, check: game.inCheck() ? turn : false, lastMove: last ? squares(last) : undefined, drawable: { autoShapes: shapes },
          movable: mine ? { color: me, dests: legalDests(game.fen()), events: { after: onMove } } : { color: undefined, dests: new Map(), events: { after: undefined } },
        });
      };
      const play = (uci) => { const m = game.move(parts(uci)); last = uci; ply++; moveSound(m.san); return m; };

      const hintBtn = h('button', { class: 'btn', disabled: true, onclick: () => {
        hints++;
        clean = false;
        streak.miss();
        const [orig, dest] = squares(p.moves[ply]);
        clear(feedback).append(h('p', {}, hints === 1 ? `Look at your ${PIECES[game.get(orig).type]} on ${orig}.` : 'Play the move the arrow shows.'));
        show([{ orig, dest: hints > 1 ? dest : undefined, brush: 'green' }]);
        hintBtn.textContent = 'Show the move';
        hintBtn.disabled = hints > 1;
      } }, 'Hint');
      clear(controls).append(hintBtn);

      const ask = () => {
        hints = 0;
        hintBtn.textContent = 'Hint';
        hintBtn.disabled = false;
        show();
      };

      const solved = async () => {
        hintBtn.disabled = true;
        const t = mainTheme(p);
        const own = p.unit && unitById(p.unit);
        const rated = h('p', { class: 'muted' }, ' ');
        heading.textContent = clean ? '✓ Solved' : 'Solved with help';
        heading.className = `puzzle-ask ${clean ? 'ok' : ''}`;
        if (clean) { sound('right', streak.right()); heading.append(streak.badge()); }
        clear(feedback).append(h('p', {}, h('b', {}, `${t.name}. `), ...richText(t.text)),
          own ? h('p', { class: 'muted' }, `From your opening: ${own.name}.`) : '',
          rated);
        const now = await savePuzzle(p, clean);
        await logPlan('puzzles');
        if (clean) right++;
        if (destroyed) return;
        rated.textContent = `${clean ? '' : 'It comes back in a few days. '}${again ? 'Repeats don’t change your rating.' : `Your rating: ${now.rating}.`}`;
        const next = h('button', { class: 'btn accent', onclick: () => present(at + 1) }, at + 1 < total ? 'Next puzzle' : 'Finish');
        clear(controls).append(next);
      };

      const wrong = async (m, fen) => {
        const first = clean;
        clean = false;
        streak.miss();
        sound('wrong');
        pulse(host, m.to, me, false);
        later(() => { if (game.fen() === fen && hintBtn.isConnected) show(); }, 500);
        const reason = h('p', { class: 'muted' }, first ? `Checking ${m.san}…` : '');
        clear(feedback).append(h('p', { class: 'bad' }, `✗ ${m.san} is not it. Try again.`), reason);
        const why = await whyWrong(fen, m, OWNER);
        if (!reason.isConnected) return;
        // Small differences are explained in terms of your repertoire, which a puzzle has nothing to do with.
        const text = why && (/your (repertoire|move)\b/.test(why) ? 'It does no harm, but there is something much better.' : why);
        if (text) { reason.textContent = text; reason.className = ''; } else reason.remove();
      };

      async function onMove(from, to) {
        const fen = game.fen();
        const promotion = isPromotion(fen, from, to) ? await pickPromotion(me) : undefined;
        if (destroyed || game.fen() !== fen) return;
        if (promotion === null) { show(); return; }
        const m = new Chess(fen).move({ from, to, promotion });
        const uci = m.from + m.to + (m.promotion || '');
        // Any checkmate solves the puzzle; otherwise only the one winning move does.
        if (uci !== p.moves[ply] && !m.san.endsWith('#')) { wrong(m, fen); return; }
        engine.stop(OWNER);
        hintBtn.disabled = true;
        play(uci);
        show();
        pulse(host, uci.slice(2, 4), me, true);
        clear(feedback).append(h('p', { class: 'ok' }, `✓ ${m.san}`));
        if (game.isCheckmate() || ply >= p.moves.length) { later(solved, 350); return; }
        later(() => { play(p.moves[ply]); ask(); clear(feedback).append(h('p', { class: 'ok' }, `✓ ${m.san}. Go on.`)); }, 600);
      }

      // The opponent's last move first: it is often the mistake.
      heading.textContent = again ? 'You missed this one before' : `Find the best move for ${sideName(me)}`;
      show();
      later(() => {
        const m = play(p.moves[0]);
        clear(feedback).append(h('p', {}, h('b', {}, `${sideName(me === 'white' ? 'black' : 'white')} played ${m.san}. `), `You are ${sideName(me)}. Look at checks, captures and threats.`));
        ask();
      }, 700);
    };
    present(0);
  }

  const failed = (e) => { if (!destroyed) clear(root).append(h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: leave }, '‹ Back')), h('div', { class: 'empty' }, e.message)); };
  (params.today ? session() : params.unit ? session({ unit: params.unit }) : home()).catch(failed);
  return { busy: () => working, destroy() { destroyed = true; stop(); } };
}
