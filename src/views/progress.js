// Progress: the badge of each opening, the milestones and what you know. Everything here is earned by
// playing from memory or in real games (exams.js, milestones.js).
import { Chessground } from '../chessboard.js';
import { h, clear } from '../ui.js';
import { allSrs } from '../db.js';
import { syncSrsFromChapters } from '../srs.js';
import { isLearned, loadLines } from '../course.js';
import { PATH } from '../path.js';
import { LEVELS, examStatus, inDays, loadExams } from '../exams.js';
import { freshCount, isStuck, loadMilestones, markShown } from '../milestones.js';
import { STEP_SIGNS } from '../art/index.js';
import { celebrate, sound } from '../feel.js';
import { planPosition } from './today.js';
import { pips } from './badges.js';
import '../today.css';

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Where every opening with lines stands: [{unit, status}].
export async function examOverview() {
  const [{ lines }, exams] = [await loadLines(), await loadExams()];
  return PATH.filter((u) => lines.get(u.id)?.length).map((u) => ({ unit: u, status: examStatus(lines.get(u.id), exams[u.id]), lines: lines.get(u.id) }));
}

// The line that leads here from Today: {text, value}.
export async function progressLine() {
  const [exams, fresh] = [await examOverview(), freshCount(await loadMilestones())];
  const ready = exams.find((e) => e.status.kind === 'ready');
  const levels = exams.reduce((n, e) => n + e.status.level, 0);
  return { text: fresh ? count(fresh, 'new milestone') : ready ? `Exam ready: ${ready.unit.name}` : 'Your badges and milestones', value: levels ? `${levels} of ${exams.length * LEVELS.length}` : '' };
}

const words = ({ kind, need, known, level, opens }) => ({
  done: 'Mastered', ready: 'Exam ready', waiting: `Exam ${opens && inDays(opens)}`, locked: level || known ? `${known} of ${count(need, 'line')}` : 'Not started',
}[kind]);

export function progressView(root, params, navigate) {
  let destroyed = false;
  const boards = [];
  const leave = () => navigate(params.back || 'today');

  function badge({ unit, status }) {
    const board = h('span', { class: 'badge-board', 'aria-hidden': 'true' });
    queueMicrotask(() => { if (!board.isConnected) return; const { fen, orientation } = planPosition(unit); boards.push(Chessground(board, { fen, orientation, viewOnly: true, coordinates: false, animation: { enabled: false } })); });
    const ready = status.kind === 'ready';
    return h('button', { class: `opening-badge ${status.level ? '' : 'none'} ${ready ? 'ready' : ''}`, 'data-unit': unit.id, onclick: () => (ready ? navigate('exam', { unit: unit.id }) : navigate('today', { opening: unit.id })) },
      board, h('b', {}, unit.name), pips(status.level), h('small', {}, words(status)));
  }

  // The exam to take, or what is missing for the next one.
  function nextExam(list) {
    const ready = list.filter((e) => e.status.kind === 'ready');
    const waiting = list.filter((e) => e.status.kind === 'waiting').sort((a, b) => a.status.opens - b.status.opens)[0];
    const near = list.filter((e) => e.status.kind === 'locked').sort((a, b) => (a.status.need - a.status.known) - (b.status.need - b.status.known))[0];
    const card = (title, text, button) => h('div', { class: 'card exam-card' }, h('h2', {}, title), h('p', {}, text), button ? h('div', { class: 'btnrow' }, button) : '');
    if (ready.length) {
      const { unit, status } = ready[0];
      return card(`Exam ready: ${unit.name}`, `Play ${count(status.need, 'line')} from memory, without hints, for the level “${status.next.name}”.${ready.length > 1 ? ` Also ready: ${ready.length - 1} more, below.` : ''}`,
        h('button', { class: 'btn accent big', onclick: () => navigate('exam', { unit: unit.id }) }, 'Take the exam'));
    }
    if (waiting) return card(`Next exam ${inDays(waiting.status.opens)}`, `${waiting.unit.name}, for the level “${waiting.status.next.name}”. The wait is part of the test: it shows what stays in your head.`);
    if (near) { const { unit, status } = near; return card(status.level ? 'Your next exam' : 'Your first exam', `${unit.name}: learn ${count(status.need - status.known, 'more line')} to open it.`, h('button', { class: 'btn accent', onclick: () => navigate('today', { opening: unit.id }) }, 'Go to its lines')); }
    return card('Every opening mastered', 'There is no exam left. Your reviews keep what you know fresh.');
  }

  const milestone = (m) => h('div', { class: 'milestone', 'data-milestone': m.id },
    h('span', { class: `step-tile step-${m.sign}`, 'aria-hidden': 'true', html: STEP_SIGNS[m.sign] }),
    h('div', { class: 'row-main' },
      h('div', { class: 'milestone-head' }, h('b', {}, m.name), m.fresh ? h('span', { class: 'run' }, 'New') : '', h('span', { class: 'milestone-count' }, `${m.reached} of ${m.of}`)),
      h('div', { class: 'row-sub' }, m.goal),
      h('div', { class: 'progress' }, h('div', { style: { width: `${Math.round(100 * m.part)}%` } }))));

  async function show() {
    await syncSrsFromChapters();
    const [exams, milestones, cards] = [await examOverview(), await loadMilestones(), await allSrs()];
    if (destroyed) return;
    const stat = (n, label) => h('div', { class: 'stat' }, h('b', {}, String(n)), h('span', {}, label));
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: leave }, params.back === 'drill' ? '‹ Drill' : '‹ Today')),
      h('div', { class: 'section-head' }, h('h2', {}, 'Progress'), h('p', { class: 'section-idea' }, 'What you can play from memory, and what you do with it in real games.')),
      nextExam(exams),
      h('div', { class: 'card' }, h('h2', {}, 'What you know'), h('div', { class: 'stats four' },
        stat(exams.reduce((n, e) => n + e.lines.filter(isLearned).length, 0), 'lines'), stat(cards.filter((c) => c.seen).length, 'moves'), stat(cards.filter(isStuck).length, 'lasting'), stat(exams.reduce((n, e) => n + e.status.level, 0), 'exams'))),
      h('div', { class: 'card' }, h('h2', {}, 'Openings'),
        h('p', { class: 'muted small' }, 'Three exams each: the first now, one a week later, one a month after that.'),
        h('div', { class: 'opening-badges' }, ...exams.map(badge))),
      h('div', { class: 'card' }, h('h2', {}, 'Milestones'), ...milestones.map(milestone)));
    window.scrollTo(0, 0);
    if (freshCount(milestones)) { celebrate(50); sound('done'); await markShown(); }
  }

  show().catch((e) => { if (!destroyed) clear(root).append(h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: leave }, '‹ Back')), h('div', { class: 'empty' }, e.message)); });
  return { destroy() { destroyed = true; for (const b of boards) b.destroy(); } };
}
