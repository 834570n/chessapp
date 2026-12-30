// Perfect run and Beat the clock (challenge.js): lines you know, one after the other, quick and
// without explanations until something goes wrong.
import { rewardNote } from './rewardNote.js';
import { Chess } from 'chess.js';
import { playBoard } from '../playBoard.js';
import { h, clear } from '../ui.js';
import { getSetting, getSrs, setSetting } from '../db.js';
import { cardMoves, grade, logReview, noteMistake } from '../srs.js';
import { lineSteps, loadLines, sayMove } from '../course.js';
import { logPlan } from '../plan.js';
import { isPromotion, pickPromotion } from '../promotion.js';
import { richText } from '../glossary.js';
import { MODES, RACE, deal, loadBests, playable, saveScore, skipTo } from '../challenge.js';
import { Run, celebrate, moveSound, pulse, sound } from '../feel.js';
import '../line.css';

// params: {mode: 'run' | 'race', back}
export function challengeView(root, params, navigate) {
  const mode = MODES[params.mode] || MODES.run;
  const race = mode.id === 'race';
  let destroyed = false;
  let playing = false;
  let board = null;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!destroyed) fn(); }, ms); timers.add(t); };
  const stopTimers = () => { for (const t of timers) clearTimeout(t); timers.clear(); };
  const leave = () => navigate(params.back || 'drill');

  async function start() {
    stopTimers();
    board?.destroy();
    board = null;
    const known = playable((await loadLines()).lines);
    const best = (await loadBests())[mode.id] || 0;
    if (destroyed) return;
    const top = h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: leave }, '‹ Back'), h('div', { class: 'spacer' }), h('span', { class: 'muted play-title' }, mode.name));
    if (!known.length) { clear(root).append(top, h('div', { class: 'empty' }, 'Learn your first line, then come back and test yourself on it.')); return; }

    const host = h('div', { class: 'cg-board-host' });
    const count = h('b', { class: 'count' }, '0');
    const clock = h('span', { class: 'clock' });
    const bar = h('div', { class: 'progress line-progress' }, h('div', { style: { width: race ? '100%' : '0%' } }));
    const text = h('div', { class: 'line-text play-text' });
    const ask = h('div', { class: 'line-ask', 'aria-live': 'polite' });
    const controls = h('div', { class: 'btnrow play-controls' });
    clear(root).append(top, h('div', { class: 'study-grid play-screen line-screen challenge' },
      h('div', { class: 'board-col' }, h('div', { class: 'challenge-head' }, count, h('span', { class: 'muted' }, best ? `Best: ${best}` : 'moves'), h('div', { class: 'spacer' }), clock), bar, h('div', { class: 'cg-wrap-outer' }, host)),
      h('div', { class: 'side-col' }, text, ask, controls)));
    window.scrollTo(0, 0);
    board = playBoard(host, { animation: 160 });

    const pack = deal(known);
    const streak = new Run();
    let score = 0;
    let lines = 0;
    let over = false;
    let end = 0; // when the time is up; the clock starts with your first move
    playing = true;

    const show = (steps, side, ply, { onMove = null, wait = false, shapes = [] } = {}) => {
      const s = steps[ply];
      const turn = s.fen.split(' ')[1] === 'w' ? 'white' : 'black';
      board.show({ fen: s.fen, orientation: side, turnColor: turn, lastMove: s.uci ? [s.from, s.to] : undefined, check: /[+#]/.test(s.san || '') ? turn : false, drawable: { autoShapes: shapes } }, { side, onMove, wait });
    };

    const left = () => Math.max(0, end - performance.now());
    const tick = () => {
      if (over) return;
      const ms = end ? left() : RACE.start * 1000;
      clock.textContent = `${Math.ceil(ms / 1000)} s`;
      clock.classList.toggle('low', ms < 10000);
      bar.firstChild.style.width = `${Math.min(100, ms / (RACE.start * 10))}%`;
      if (end && !ms) { finish(); return; }
      later(tick, 100);
    };
    const addTime = (seconds) => { if (race && end) end += seconds * 1000; };

    const save = async (own, right, san) => {
      const card = own.card && await getSrs(own.card.key);
      if (!card?.seen) return;
      const due = card.due <= Date.now();
      if (!right) await grade(noteMistake(card, san), 'again');
      else if (due) { await grade(card, 'good'); await setSetting('reviewLog', logReview(await getSetting('reviewLog', {}))); }
    };

    const nextLine = (before) => {
      const line = pack.next().value;
      const steps = lineSteps(line);
      const at = skipTo(line, before);
      clear(text).append(h('p', { class: 'muted' }, `You play ${line.side === 'white' ? 'White' : 'Black'}.`)); // the opening's name would tell its first moves
      clear(ask);
      board.cancelMove(); // another position
      show(steps, line.side, at, { wait: true });
      board.pause(() => go(line, steps, at + 1), at ? 450 : 250);
    };

    const go = (line, steps, ply) => {
      if (over) return;
      if (ply >= steps.length) {
        lines++;
        addTime(RACE.line);
        sound('done');
        clear(ask).append(h('b', { class: 'ok' }, race ? `Line finished: +${RACE.line} seconds` : 'Line finished'));
        board.pause(() => nextLine(line), 600);
        return;
      }
      const own = line.own.find((o) => o.at === ply - 1);
      if (!own) { show(steps, line.side, ply, { wait: ply + 1 < steps.length }); moveSound(steps[ply].san); board.pause(() => go(line, steps, ply + 1), 260); return; }
      question(line, steps, ply, own);
    };

    const question = (line, steps, ply, own) => {
      const step = steps[ply];
      const { side } = line;
      const { fen } = steps[ply - 1];
      let missed = false;
      let answered = false;
      const arrow = [{ orig: step.from, dest: step.to, brush: 'green' }];
      const reset = () => show(steps, side, ply - 1, { onMove, shapes: missed ? arrow : [] });
      clear(ask).append(h('b', {}, 'Your move'));
      const onMove = async (from, to) => {
        const promotion = isPromotion(fen, from, to) ? await pickPromotion(side) : undefined;
        if (over || answered) return;
        if (promotion === null) { reset(); return; }
        if (race && !end) end = performance.now() + RACE.start * 1000;
        const mv = new Chess(fen).move({ from, to, promotion });
        const uci = mv.from + mv.to + (mv.promotion || '');
        if (uci === step.uci) {
          answered = true;
          moveSound(step.san);
          pulse(host, step.to, side, true);
          show(steps, side, ply, { wait: ply + 1 < steps.length });
          if (!missed) {
            score++;
            sound('right', streak.right());
            count.textContent = score;
            if (!race) bar.firstChild.style.width = `${best ? Math.min(100, (100 * score) / best) : 100}%`;
            save(own, true);
          }
          clear(ask).append(h('b', { class: 'ok' }, `✓ ${step.number}${step.san}`), streak.badge());
          board.pause(() => go(line, steps, ply + 1), 240);
          return;
        }
        // Another move of your repertoire costs nothing, but this line's move is for you to find.
        if (own.card && cardMoves(own.card).some((m) => m.uci === uci)) {
          clear(ask).append(`${mv.san} is in your repertoire too, but this line goes another way. `, h('b', {}, missed ? `${sayMove(step)}.` : 'What else do you play here?'));
          board.pause(() => { if (!answered && !over) reset(); }, 350);
          return;
        }
        sound('wrong');
        pulse(host, mv.to, side, false);
        if (!missed) await save(own, false, mv.san);
        if (over) return;
        streak.miss();
        missed = true;
        if (!race) { finish({ line, steps, ply, mv }); return; }
        addTime(-RACE.miss);
        clear(ask).append(h('span', { class: 'bad' }, `−${RACE.miss} seconds. `), h('b', {}, `${sayMove(step)}.`));
        board.pause(() => { if (!answered && !over) reset(); }, 350);
      };
      reset();
    };

    // `miss`: the mistake that ended a perfect run.
    const finish = async (miss = null) => {
      over = true;
      playing = false;
      stopTimers();
      board.clearPause();
      board.lock();
      const { best: top2, isNew } = await saveScore(mode.id, score);
      if (score) await logPlan('challenges');
      if (destroyed) return;
      clock.textContent = '';
      clear(ask);
      if (isNew) { celebrate(60); sound('perfect'); } else sound('done');
      if (miss) {
        const step = miss.steps[miss.ply];
        later(() => show(miss.steps, miss.line.side, miss.ply - 1, { shapes: [{ orig: step.from, dest: step.to, brush: 'green' }] }), 450);
      }
      const step = miss?.steps[miss.ply];
      clear(text).append(h('div', { class: 'finish' }, h('b', { class: 'big-score' }, String(score)), h('div', {}, h('h2', {}, isNew ? 'New best!' : !score ? 'Not started' : race ? 'Time is up' : 'Good run'), h('p', { class: 'muted' }, `${mode.unit}${isNew ? '' : ` · best ${top2}`}`))),
        miss ? h('p', {}, h('b', { class: 'bad' }, `${miss.mv.san}? `), h('b', {}, `The move is ${step.san}. `), ...richText(step.text || '')) : h('p', {}, score ? `${lines} ${lines === 1 ? 'line' : 'lines'} finished, ${streak.best} right in a row.` : race ? 'The clock starts with your first move.' : 'Play the moves you know from memory.'), score ? rewardNote() : '');
      text.scrollTop = 0;
      clear(controls).append(h('button', { class: 'btn accent', onclick: () => start().catch(failed) }, 'Again'), h('button', { class: 'btn', onclick: leave }, 'Done'));
    };

    clear(controls).append(h('button', { class: 'btn', onclick: () => { if (!over) finish(); } }, 'Stop'));
    if (race) tick();
    nextLine(null);
  }

  const failed = (e) => { if (!destroyed) clear(root).append(h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: leave }, '‹ Back')), h('div', { class: 'empty' }, e.message)); };
  start().catch(failed);
  return { busy: () => playing, destroy() { destroyed = true; stopTimers(); board?.destroy(); } };
}
