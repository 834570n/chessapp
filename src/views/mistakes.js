// Practise the mistakes from your own games: find a better move than the one you played.
import { picture } from '../art/index.js';
import { Chessground } from 'chessground';
import { Chess } from 'chess.js';
import { h, clear, remeasureOnTouch } from '../ui.js';
import { logPlan } from '../plan.js';
import { legalDests, logReview } from '../srs.js';
import { getSetting, setSetting } from '../db.js';
import { DrillSession } from '../session.js';
import { engine } from '../engine.js';
import { explainWrongMove } from '../review.js';
import { isPromotion, pickPromotion } from '../promotion.js';
import { richText } from '../glossary.js';
import { Run, moveSound, pulse, scoreRing, sound } from '../feel.js';
import { loadMistakes, readyMistakes, mistakePosition, goodEnough, gradeMistake, SESSION } from '../mistakes.js';

const OWNER = 'mistakes';
const squares = (uci) => [uci.slice(0, 2), uci.slice(2, 4)];

// params: {game} practises one game's mistakes; {back} is the tab to return to.
export function mistakesView(root, params, navigate) {
  let destroyed = false;
  let cg = null;
  let working = false;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!destroyed) fn(); }, ms); timers.add(t); };
  const leave = () => (params.game ? navigate('games', { game: params.game }) : navigate(params.back || 'games'));

  async function start() {
    const all = await loadMistakes();
    const list = params.game ? all.filter((m) => m.game.id === params.game) : readyMistakes(all).slice(0, SESSION);
    if (destroyed) return;
    const info = h('div', { class: 'drill-info play-text' });
    const controls = h('div', { class: 'btnrow play-controls' });
    const host = h('div', { class: 'cg-board-host' });
    const bar = h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: leave }, '‹ Back'), h('div', { class: 'spacer' }), h('span', { class: 'muted' }, 'My mistakes'));
    if (!list.length) {
      clear(root).append(bar, h('div', { class: 'empty' }, picture('idle'), all.length ? 'No mistakes to practise right now. They come back when it is time to repeat them.' : 'No mistakes to practise yet. Analyze your games in My Games first.'));
      return;
    }
    clear(root).append(bar, h('div', { class: 'study-grid play-screen' }, h('div', { class: 'board-col' }, h('div', { class: 'cg-wrap-outer' }, host)), h('div', { class: 'side-col' }, info, controls)));
    window.scrollTo(0, 0);
    cg = Chessground(host, { animation: { duration: 200 }, premovable: { enabled: false }, drawable: { enabled: false }, movable: { free: false, showDests: true } });
    remeasureOnTouch(host, cg);
    working = true;
    const streak = new Run();
    const session = new DrillSession(list.map((m) => ({ key: m.id, seen: true, mistake: m })), { flow: false });

    const present = (step) => {
      if (destroyed) return;
      engine.stop(OWNER);
      if (!step) {
        working = false;
        sound(session.right === session.passed ? 'perfect' : 'done');
        clear(info).append(h('div', { class: 'finish' }, scoreRing(session.right, session.passed), h('div', {}, h('h2', {}, 'Session done'), h('p', { class: 'muted' }, `${session.right} of ${session.passed} first try`))),
          h('p', { class: 'muted' }, 'These positions come back later, so the better move sticks.'), picture(session.right ? 'cheer' : 'idle'));
        clear(controls).append(h('button', { class: 'btn accent', onclick: leave }, 'Done'));
        return;
      }
      const m = step.card.mistake;
      const pos = mistakePosition(m);
      const color = m.game.myColor;
      const rival = color === 'white' ? m.game.black : m.game.white;
      let missed = false;
      const feedback = h('div', { class: 'drill-feedback', 'aria-live': 'polite' });
      const heading = h('h3', {}, `You played ${pos.played.san} here. Find a better move.`);
      info.scrollTop = 0;
      clear(info).append(
        h('div', { class: 'muted play-status' }, h('b', { class: 'drill-mode' }, step.again ? 'Once more' : 'From your game'), ` · ${session.passed} / ${session.total} done · against ${rival}`),
        heading, feedback);
      clear(controls).append(h('button', { class: 'btn', onclick: () => {
        missed = true;
        const [orig, dest] = squares(pos.best.uci);
        cg.set({ drawable: { autoShapes: [{ orig, dest, brush: 'green' }] } });
        clear(feedback).append(h('div', { class: 'answer' }, `Answer: ${pos.best.san} (play it on the board)`), pos.better ? h('div', { class: 'comment' }, ...richText(pos.better)) : '');
      } }, 'Show answer'));
      const check = new Chess(pos.fen).inCheck() ? color : false;
      const reset = () => cg.set({
        fen: pos.fen, orientation: color, turnColor: color, check, lastMove: pos.prev ? squares(pos.prev.uci) : undefined,
        movable: { color, dests: legalDests(pos.fen), events: { after: onMove } },
      });

      const right = (text, mv) => {
        moveSound(mv.san);
        pulse(host, mv.to, color, true);
        if (!missed) sound('right', streak.right());
        cg.set({ movable: { color: undefined }, drawable: { autoShapes: [] } });
        heading.remove(); // the result takes its place
        clear(feedback).append(h('div', { class: 'ok' }, text, missed ? '' : streak.badge()), pos.better ? h('div', { class: 'comment' }, ...richText(pos.better)) : '',
          h('div', { class: 'comment' }, h('b', {}, `Your ${pos.played.san}: `), ...richText(pos.text)));
        clear(controls).append(h('button', { class: 'btn accent', onclick: async (e) => {
          e.currentTarget.disabled = true;
          const saved = await gradeMistake(m, !missed);
          await logPlan('mistakes');
          session.tested(step, !missed, { ...step.card, mistake: saved });
          if (!missed) await setSetting('reviewLog', logReview(await getSetting('reviewLog', {})));
          present(session.next());
        } }, 'Next'), missed ? h('span', { class: 'muted small' }, 'This one comes back before the session ends.') : '');
      };

      const wrong = (text) => { missed = true; streak.miss(); sound('wrong'); clear(feedback).append(h('div', { class: 'bad' }, `✗ ${text}`), h('div', { class: 'muted small' }, 'Try again.')); reset(); };

      const onMove = async (from, to) => {
        const promotion = isPromotion(pos.fen, from, to) ? await pickPromotion(color) : undefined;
        if (destroyed) return;
        if (promotion === null) { reset(); return; }
        const after = new Chess(pos.fen);
        const mv = after.move({ from, to, promotion });
        const uci = mv.from + mv.to + (mv.promotion || '');
        if (uci === pos.best.uci || after.isCheckmate()) { right(`✓ ${mv.san}`, mv); return; }
        if (uci === pos.played.uci) { later(() => wrong(`That is the move from the game. ${pos.text}`), 400); return; }
        // Another move can be just as good: ask the engine.
        cg.set({ movable: { color: undefined } });
        clear(feedback).append(h('div', { class: 'muted' }, `Checking ${mv.san}…`));
        let before; let reply;
        try {
          await engine.start(await getSetting('engineKind', 'lite'), await getSetting('bridgeUrl', 'ws://localhost:8765'));
          [before] = await engine.analyse(pos.fen, { depth: 13, owner: OWNER });
          reply = after.isGameOver() ? { score: 0, pv: [] } : (await engine.analyse(after.fen(), { depth: 13, owner: OWNER }))[0];
        } catch (e) { /* no engine: only the review's move counts */ }
        if (destroyed || !feedback.isConnected) return;
        if (before && reply && goodEnough(color, before.score, reply.score)) { right(`✓ ${mv.san} is good too. The review’s move was ${pos.best.san}.`, mv); return; }
        wrong((before && reply && reply.pv.length && explainWrongMove(pos.fen, { san: mv.san, uci }, before, reply)) || `${mv.san} is not the best here.`);
      };

      // Show the opponent's last move first.
      if (pos.before) {
        cg.set({ fen: pos.before, orientation: color, lastMove: undefined, check: false, movable: { color: undefined }, drawable: { autoShapes: [] } });
        later(() => { cg.set({ drawable: { autoShapes: [] } }); reset(); }, 450);
      } else { cg.set({ drawable: { autoShapes: [] } }); reset(); }
    };
    present(session.next());
  }

  start();
  return { busy: () => working, destroy() { destroyed = true; engine.stop(OWNER); for (const t of timers) clearTimeout(t); if (cg) cg.destroy(); } };
}
