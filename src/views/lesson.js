// Plays one lesson of the fundamentals course: look at a position, find a move on the board,
// or answer a question. Finishing the last step marks the lesson as done.
import { Chessground } from 'chessground';
import { Chess } from 'chess.js';
import { h, clear, remeasureOnTouch } from '../ui.js';
import { getSetting, setSetting } from '../db.js';
import { legalDests } from '../srs.js';
import { richText } from '../glossary.js';
import { LESSONS, nextLesson } from '../lessons.js';
import { celebrate, moveSound, pulse, sound } from '../feel.js';

// The position of a step, with the move that led to it.
export function stepPosition(step) {
  const ch = new Chess(step.fen);
  let last = null;
  for (const san of (step.moves || '').split(' ').filter(Boolean)) last = ch.move(san);
  return { fen: ch.fen(), lastMove: last ? [last.from, last.to] : undefined, check: ch.inCheck() };
}

// What a move (SAN) on an `answers` step means: {ok, text}.
export function judge(step, san) {
  const plain = (s) => s.replace(/[+#]$/, '');
  const same = (s) => plain(s) === plain(san);
  if (step.answers.some(same)) return { ok: true, text: step.good };
  const known = Object.keys(step.wrong || {}).find(same);
  return { ok: false, text: known ? step.wrong[known] : `That isn’t the move this lesson is looking for. ${step.hint}` };
}

// `onward`, if given, tells what comes after the lesson: {name, go} or null.
export function playLesson(root, lesson, { exit, open, onward = async () => null }) {
  let i = 0;
  let destroyed = false;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!destroyed) fn(); }, ms); timers.add(t); };
  const host = h('div', { class: 'cg-board-host' });
  const dots = h('div', { class: 'lesson-dots', role: 'img' }, ...lesson.steps.map(() => h('i')));
  const panel = h('div', { class: 'lesson-panel play-text', 'aria-live': 'polite' });
  const controls = h('div', { class: 'btnrow play-controls' });
  const screen = h('div', { class: 'study-grid play-screen' }, h('div', { class: 'board-col' }, h('div', { class: 'cg-wrap-outer' }, host)),
    h('div', { class: 'side-col' }, h('div', { class: 'lesson-head' }, h('b', {}, lesson.name), dots), panel, controls));
  clear(root).append(
    h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: exit }, '‹ Back'), h('div', { class: 'spacer' }), h('span', { class: 'muted small' }, `Lesson ${LESSONS.indexOf(lesson) + 1} of ${LESSONS.length}`)),
    screen);
  const cg = Chessground(host, { animation: { duration: 200 }, premovable: { enabled: false }, drawable: { enabled: false }, movable: { free: false } });
  remeasureOnTouch(host, cg);

  const drawings = (step) => (step.shapes || []).map(([orig, dest, brush]) => ({ orig, dest: dest || undefined, brush }));
  const back = () => (i ? h('button', { class: 'btn', onclick: () => { i--; show(); } }, 'Previous') : '');
  const next = () => h('button', { class: 'btn accent', onclick: () => { i++; if (i < lesson.steps.length) show(); else finish(); } }, i + 1 < lesson.steps.length ? 'Next' : 'Finish lesson');
  const say = (ok, text) => h('div', { class: `comment ${ok ? 'right' : 'wrong'}` }, h('b', {}, ok ? '✓ ' : '✗ '), ...richText(text));

  function show() {
    const step = lesson.steps[i];
    const { fen, lastMove, check } = stepPosition(step);
    const turn = fen.split(' ')[1] === 'w' ? 'white' : 'black';
    [...dots.children].forEach((d, n) => { d.className = n < i ? 'done' : n === i ? 'now' : ''; });
    dots.setAttribute('aria-label', `Step ${i + 1} of ${lesson.steps.length}`);
    screen.classList.toggle('wordy', !!step.options); // answers need more room than the board does
    const feedback = h('div');
    const reset = () => cg.set({
      fen, lastMove, check: check ? turn : false, turnColor: turn, orientation: step.side || 'white', drawable: { autoShapes: drawings(step) },
      movable: { color: step.answers ? turn : undefined, dests: step.answers ? legalDests(fen) : new Map(), events: { after: onMove } },
    });
    const onMove = (from, to) => {
      const mv = new Chess(fen).move({ from, to, promotion: 'q' });
      const verdict = judge(step, mv.san);
      clear(feedback).append(say(verdict.ok, verdict.text));
      pulse(host, to, turn, verdict.ok);
      if (!verdict.ok) { sound('wrong'); later(reset, 600); return; }
      moveSound(mv.san);
      sound('right', 1);
      for (const t of timers) clearTimeout(t);
      panel.querySelector('.lesson-ask').remove(); // the result takes its place, so it fits
      cg.set({ movable: { color: undefined }, drawable: { autoShapes: [] } });
      clear(controls).append(back(), next());
    };
    clear(controls).append(back());
    if (step.options) {
      // A wrong answer turns into the reason it is wrong (only the latest stays), and the right one stays alone with its
      // reason, so the explanation fits on a phone without scrolling.
      const buttons = step.options.map((o) => {
        const b = h('button', { class: 'btn option', onclick: () => {
          if (o.ok) sound('right', 1); else sound('wrong');
          if (!o.ok) { b.parentElement.querySelector('.comment')?.remove(); b.replaceWith(h('div', { class: 'comment wrong' }, h('b', {}, `✗ ${o.text} `), ...richText(o.why))); return; }
          b.classList.add('is-right');
          b.disabled = true;
          clear(b.parentElement).append(b);
          clear(feedback).append(say(true, o.why));
          panel.scrollTop = 0;
          controls.append(next());
        } }, o.text);
        return b;
      });
      clear(panel).append(h('p', { class: 'lesson-ask' }, ...richText(step.ask)), h('div', { class: 'options' }, ...buttons), feedback);
    } else if (step.answers) {
      clear(panel).append(h('p', { class: 'lesson-ask' }, ...richText(step.ask)), feedback);
      controls.append(h('button', { class: 'btn', onclick: () => {
        const mv = new Chess(fen).move(step.answers[0]);
        cg.set({ drawable: { autoShapes: [{ orig: mv.from, dest: mv.to, brush: 'green' }] } });
        clear(feedback).append(h('p', { class: 'muted' }, step.hint));
      } }, 'Hint'));
    } else {
      clear(panel).append(h('p', { class: 'lesson-text' }, ...richText(step.text)));
      controls.append(next());
    }
    reset();
    panel.scrollTop = 0;
    window.scrollTo(0, 0);
  }

  async function finish() {
    const done = { ...(await getSetting('lessonsDone', {})), [lesson.id]: Date.now() };
    await setSetting('lessonsDone', done);
    const then = await onward();
    if (destroyed) return;
    [...dots.children].forEach((d) => { d.className = 'done'; });
    const after = nextLesson(done);
    sound('done');
    celebrate();
    clear(panel).append(h('h2', {}, 'Lesson finished'), h('p', {}, after ? `Next in the course: ${after.name}. ${after.summary}` : 'That was the whole course. You can repeat any lesson when you like.'));
    clear(controls).append(then ? h('button', { class: 'btn accent', onclick: then.go }, `Next: ${then.name}`) : h('button', { class: 'btn accent', onclick: exit }, 'Done'), after ? h('button', { class: 'btn', onclick: () => open(after) }, 'Next lesson') : '');
  }

  show();
  return { destroy() { destroyed = true; for (const t of timers) clearTimeout(t); cg.destroy(); } };
}
