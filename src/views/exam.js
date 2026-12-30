// The exam of one opening (exams.js has the rules): lines you know from memory, every position once.
// Nothing helps: a wrong move is put right on the board and the line goes on. The reasons come at the end.
import { rewardNote } from './rewardNote.js';
import { Chess } from 'chess.js';
import { playBoard } from '../playBoard.js';
import { h, clear } from '../ui.js';
import { getSetting, getSrs, setSetting } from '../db.js';
import { cardMoves, grade, logReview, noteMistake } from '../srs.js';
import { lineSteps, loadLines } from '../course.js';
import { unit as unitById } from '../path.js';
import { logPlan } from '../plan.js';
import { isPromotion, pickPromotion } from '../promotion.js';
import { richText } from '../glossary.js';
import { LEVELS, allowed, examLines, examPassed, examStatus, examTried, inDays, loadExams, passed, position, questions } from '../exams.js';
import { celebrate, moveSound, pulse, scoreRing, sound } from '../feel.js';
import { pips } from './badges.js';
import '../line.css';

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const PAUSE = { played: 280, next: 380, missed: 1300 };

// params: {unit, back, backTo}
export function examView(root, params, navigate) {
  const opening = unitById(params.unit);
  let destroyed = false;
  let playing = false;
  let board = null;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!destroyed) fn(); }, ms); timers.add(t); };
  const leave = () => navigate(params.back || 'progress', params.backTo || { tab: 'openings' });

  const host = h('div', { class: 'cg-board-host' });
  const tally = h('span', { class: 'exam-tally' });
  const bar = h('div', { class: 'progress line-progress' }, h('div'));
  const text = h('div', { class: 'line-text play-text' });
  const ask = h('div', { class: 'line-ask', 'aria-live': 'polite' });
  const controls = h('div', { class: 'btnrow play-controls' });
  const side = opening?.side || 'white';

  const show = (steps, ply, { onMove = null, wait = false, shapes = [] } = {}) => {
    const s = steps[ply];
    const turn = s.fen.split(' ')[1] === 'w' ? 'white' : 'black';
    board.show({
      fen: s.fen, orientation: side, turnColor: turn, lastMove: s.uci ? [s.from, s.to] : undefined, check: /[+#]/.test(s.san || '') ? turn : false, drawable: { autoShapes: shapes },
    }, { side, onMove, wait });
  };

  const say = (...parts) => {
    text.classList.remove('tight');
    clear(text).append(...parts);
    text.scrollTop = 0;
    if (text.scrollHeight > text.clientHeight + 1) text.classList.add('tight'); // a long reason, on a small screen
  };

  async function open() {
    const own = opening && (await loadLines()).lines.get(opening.id);
    const status = own && examStatus(own, (await loadExams())[opening.id]);
    if (destroyed) return;
    if (status?.kind !== 'ready') { leave(); return; }
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: leave }, '‹ Back'), h('div', { class: 'spacer' }), h('span', { class: 'muted play-title' }, 'Exam')),
      h('div', { class: 'study-grid play-screen line-screen exam' },
        h('div', { class: 'board-col' }, h('div', { class: 'challenge-head' }, tally), bar, h('div', { class: 'cg-wrap-outer' }, host)),
        h('div', { class: 'side-col' }, text, ask, controls)));
    window.scrollTo(0, 0);
    board = playBoard(host, { orientation: side, animation: 160 });
    board.lock();
    const lines = examLines(own, status.need);
    const total = questions(lines);
    tally.textContent = `${count(total, 'move')} to find`;
    say(h('h2', {}, opening.name),
      h('p', {}, `${count(lines.length, 'line')} from memory, for the level “${status.next.name}”. No hints, and one try at each move.`),
      h('p', { class: 'muted' }, `${allowed(total) ? `You may miss ${allowed(total)}.` : 'Every move counts.'} You have one try a day.`));
    clear(controls).append(h('button', { class: 'btn accent', onclick: () => run(lines, total, status) }, 'Start exam'));
  }

  function run(lines, total, status) {
    const answered = new Set(); // the positions asked about so far
    const misses = [];
    let over = false;
    playing = true;
    clear(text); clear(controls).append(h('button', { class: 'btn', onclick: () => finish(true) }, 'Stop'));
    if (allowed(total)) text.append(h('p', { class: 'muted' }, `${allowed(total)} ${allowed(total) === 1 ? 'miss' : 'misses'} allowed.`));

    const count2 = () => {
      tally.textContent = `${answered.size} of ${total}${misses.length ? ` · ${misses.length} missed` : ''}`;
      bar.firstChild.style.width = `${(100 * answered.size) / total}%`;
    };
    count2();

    const save = async (own, right, san) => {
      const card = own.card && await getSrs(own.card.key);
      if (!card) return;
      const due = card.due <= Date.now();
      if (!right) await grade(noteMistake(card, san), 'again');
      else if (due) await grade(card, 'good');
      if (!right || due) await setSetting('reviewLog', logReview(await getSetting('reviewLog', {})));
    };

    const line = (n) => {
      if (over) return;
      if (n >= lines.length) { finish(); return; }
      const first = lines[n].own.find((o) => !answered.has(position(o)));
      if (!first) { line(n + 1); return; } // the lines before went through all of it
      const steps = lineSteps(lines[n]);
      const from = Math.max(0, first.at - 2); // what you have already played is not played out again
      board.cancelMove(); // another position
      show(steps, from, { wait: true });
      clear(ask).append(h('b', {}, `Line ${n + 1} of ${lines.length}`));
      board.pause(() => go(n, steps, from + 1), 800);
    };

    const go = (n, steps, ply) => {
      if (over) return;
      if (ply >= steps.length) { board.pause(() => line(n + 1), 500); return; }
      const own = lines[n].own.find((o) => o.at === ply - 1);
      if (own && !answered.has(position(own))) { question(n, steps, ply, own); return; }
      show(steps, ply, { wait: ply + 1 < steps.length });
      moveSound(steps[ply].san);
      board.pause(() => go(n, steps, ply + 1), PAUSE.played);
    };

    const question = (n, steps, ply, own) => {
      const step = steps[ply];
      const { fen } = steps[ply - 1];
      let done = false;
      clear(ask).append(h('b', {}, 'Your move'));
      const onMove = async (from, to) => {
        const promotion = isPromotion(fen, from, to) ? await pickPromotion(side) : undefined;
        if (over || done) return;
        if (promotion === null) { show(steps, ply - 1, { onMove }); return; }
        done = true;
        const mv = new Chess(fen).move({ from, to, promotion });
        const uci = mv.from + mv.to + (mv.promotion || '');
        const same = uci === step.uci;
        // Any move of your repertoire is right, also one that belongs to another line.
        const right = same || (!!own.card && cardMoves(own.card).some((m) => m.uci === uci));
        if (!answered.size) await examTried(opening.id);
        answered.add(position(own));
        if (!right) misses.push({ steps, ply, san: mv.san });
        count2();
        pulse(host, mv.to, side, right);
        if (right) { moveSound(mv.san); clear(ask).append(h('b', { class: 'ok' }, `✓ ${step.number}${mv.san}`), same ? '' : ` This line goes on with ${step.san}.`); } else {
          sound('wrong');
          clear(ask).append(h('span', { class: 'bad' }, `✗ ${mv.san}. `), h('b', {}, `The move was ${step.san}.`));
        }
        const on = () => { if (!over) show(steps, ply, { wait: ply + 1 < steps.length }); };
        if (same) on();
        await save(own, right, mv.san);
        if (over || destroyed) return;
        if (same) { board.pause(() => go(n, steps, ply + 1), PAUSE.next); return; }
        // The right move takes the place of another one, after a moment to see it. A pre-move does not shorten this.
        later(on, 450);
        later(() => go(n, steps, ply + 1), PAUSE.missed);
      };
      show(steps, ply - 1, { onMove });
    };

    const finish = async (stopped = false) => {
      if (over) return;
      over = true;
      for (const t of timers) clearTimeout(t);
      timers.clear();
      board.clearPause();
      board.lock();
      const asked = answered.size;
      const won = !stopped && passed(misses.length, asked);
      if (won) await examPassed(opening.id);
      if (asked) await logPlan('exams');
      playing = false;
      if (destroyed) return;
      result({ won, asked, misses, stopped, total, level: status.level });
    };

    line(0);
  }

  function result(end) {
    const { won, asked, misses, stopped, total, level } = end;
    board.lock({ shapes: [] });
    clear(ask); clear(controls);
    if (!asked) { leave(); return; }
    if (won && !end.seen) { celebrate(80); sound('perfect'); } else if (!end.seen) sound('done');
    end.note ||= rewardNote();
    end.seen = true; // back from the mistakes there is no second party
    const reached = won ? level + 1 : level;
    const next = LEVELS[reached];
    say(
      h('div', { class: 'finish' }, scoreRing(asked - misses.length, asked), h('div', {}, h('h2', {}, won ? `${opening.name}: ${LEVELS[level].name}` : stopped ? 'Stopped early' : 'Not yet'), h('p', { class: 'muted' }, `${asked - misses.length} of ${asked} right`))),
      pips(reached),
      h('p', {}, won ? (next ? `The exam for “${next.name}” opens ${inDays(new Date().setDate(new Date().getDate() + next.wait))}.` : 'You have shown it three times, over more than a month. This opening is yours.')
        : `${stopped ? '' : `At most ${allowed(total) === 1 ? '1 miss' : `${allowed(total)} misses`} would have passed. `}The moves you missed are back in your reviews. You can try again tomorrow.`), end.note);
    if (misses.length) controls.append(h('button', { class: `btn ${won ? '' : 'accent'}`, onclick: () => look(end, 0) }, `See ${misses.length === 1 ? 'the miss' : `the ${misses.length} misses`}`));
    controls.append(h('button', { class: `btn ${won || !misses.length ? 'accent' : ''}`, onclick: leave }, 'Done'));
  }

  // One missed move at a time, with its reason.
  function look(end, i) {
    const { steps, ply, san } = end.misses[i];
    const step = steps[ply];
    show(steps, ply - 1, { shapes: [{ orig: step.from, dest: step.to, brush: 'green' }] });
    clear(ask);
    say(h('p', { class: 'muted' }, `Miss ${i + 1} of ${end.misses.length}: you played ${san}`), h('h2', {}, `${step.number}${step.san}`), step.text ? h('p', {}, ...richText(step.text)) : '');
    const last = i + 1 >= end.misses.length;
    clear(controls).append(h('button', { class: 'btn', onclick: () => (i ? look(end, i - 1) : result(end)) }, 'Back'), h('button', { class: 'btn accent', onclick: () => (last ? leave() : look(end, i + 1)) }, last ? 'Done' : 'Next'));
  }

  open().catch((e) => { if (!destroyed) clear(root).append(h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: leave }, '‹ Back')), h('div', { class: 'empty' }, e.message)); });
  return { busy: () => playing, destroy() { destroyed = true; for (const t of timers) clearTimeout(t); board?.destroy(); } };
}
