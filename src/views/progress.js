// Progress: your rank and the goals of this week, the badge of each opening, achievements, and what there is to
// unlock. All of it is worked out from what the app keeps (rewards.js, exams.js, milestones.js, unlocks.js).
import { Chessground } from '../chessboard.js';
import { h, clear } from '../ui.js';
import { syncSrsFromChapters } from '../srs.js';
import { isLearned, loadLines } from '../course.js';
import { PATH } from '../path.js';
import { loadTraining } from '../training.js';
import { LEVELS, examStatus, inDays, loadExams } from '../exams.js';
import { GROUPS, freshCount, isStuck, markShown } from '../milestones.js';
import { loadRewards } from '../rewards.js';
import { unlockState } from '../unlocks.js';
import { look } from '../look.js';
import { nextRung } from '../ladder.js';
import { chooseLook, currentTheme, ownPiece, pieceImage, styleImage } from '../themes/index.js';
import { alsoRow } from './alsoRow.js';
import { STEP_SIGNS } from '../art/index.js';
import { celebrate, moveSound, sound } from '../feel.js';
import { planPosition } from './today.js';
import { pips } from './badges.js';
import '../today.css';

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Where each opening you learn stands: [{unit, status}].
export async function examOverview(known = null) {
  const [lines, exams, { openings }] = [known || (await loadLines()).lines, await loadExams(), await loadTraining()];
  return PATH.filter((u) => lines.get(u.id)?.length && (openings.includes(u.id) || exams[u.id] || lines.get(u.id).some(isLearned))).map((u) => ({ unit: u, status: examStatus(lines.get(u.id), exams[u.id]), lines: lines.get(u.id) }));
}

const big = (n) => n.toLocaleString('en-US');

// The line that leads here from Today, from what Today has loaded ({lines, games}): {text, value}.
export async function progressLine(have) {
  const [exams, { milestones, rank, goals }] = [await examOverview(have.lines), await loadRewards(have)];
  const fresh = freshCount(milestones);
  const ready = exams.find((e) => e.status.kind === 'ready');
  const open = goals.filter((g) => !g.done);
  return { text: fresh ? count(fresh, 'new achievement') : ready ? `Exam ready: ${ready.unit.name}` : open.length ? `This week: ${open[0].text.toLowerCase()}` : 'All goals of this week reached', value: rank.name };
}

const TABS = [['now', 'Week'], ['openings', 'Openings'], ['achievements', 'Achievements'], ['rewards', 'Rewards']];
const dayName = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const weekName = (start) => `Week of ${dayName(start)}`;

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

  // ---- This week -------------------------------------------------------------------------

  const bar = (part) => h('div', { class: 'progress' }, h('div', { style: { width: `${Math.round(100 * part)}%` } }));
  function rankCard({ rank }, soon) {
    return h('div', { class: 'card rank-card' },
      h('span', { class: 'rank-piece', 'aria-hidden': 'true', style: { backgroundImage: ownPiece(rank.piece, 'white') } }),
      h('div', { class: 'row-main' }, h('h2', {}, rank.name), h('p', {}, `${big(rank.xp)} XP. ${big(rank.left)} more to ${rank.next}.`), bar(rank.part), soon ? h('p', { class: 'muted small' }, `Next reward: ${soon.name}. ${soon.how}.`) : ''));
  }
  const goalCard = ({ goals }) => h('div', { class: 'card' }, h('h2', {}, 'Goals of this week'),
    h('p', { class: 'muted small' }, '40 XP each, and 80 on top for all three. New ones every Monday.'),
    ...goals.map((g) => h('div', { class: `milestone goal ${g.done ? 'done' : ''}` },
      h('span', { class: `step-tile step-${g.sign}`, 'aria-hidden': 'true', html: STEP_SIGNS[g.done ? 'check' : g.sign] }),
      h('div', { class: 'row-main' }, h('div', { class: 'milestone-head' }, h('b', {}, g.text), h('span', { class: 'milestone-count' }, `${g.have} of ${g.target}`)), bar(g.have / g.target)))));

  // Your weeks against each other: the best five, and this one.
  function weekCard({ weeks }) {
    const now = weeks.find((w) => w.now);
    const above = weeks[now.place - 2];
    const shown = weeks.filter((w) => w.place <= 5 || w.now);
    const most = Math.max(1, weeks[0].xp);
    return h('div', { class: 'card' }, h('h2', {}, 'Your weeks'),
      h('p', { class: 'muted small' }, above ? `${big(above.xp - now.xp + 1)} XP more and this week passes the week of ${dayName(above.start)}.` : weeks.length > 1 ? 'This is your best week so far.' : 'From next week on you play against your own best weeks.'),
      h('ol', { class: 'week-table' }, ...shown.map((w) => h('li', { class: w.now ? 'now' : '' }, h('b', { class: 'place' }, String(w.place)), h('span', { class: 'row-main' }, h('span', {}, w.now ? 'This week' : weekName(w.start)), bar(w.xp / most)), h('b', {}, `${big(w.xp)} XP`)))));
  }

  // ---- Rewards -----------------------------------------------------------------------------

  const KINDS = [['board', 'Boards', 'Your board, whichever theme is on.'], ['pieces', 'Pieces', 'Use these pieces with any theme.'], ['sound', 'Move sounds', 'How a piece lands on the board.']];
  function rewards(r) {
    const all = unlockState(r);
    return KINDS.map(([kind, name, about]) => {
      const own = all.filter((u) => u.kind === kind);
      const options = [{ id: '', kind, name: kind === 'sound' ? 'Wood' : 'Theme’s own', open: true }, ...own];
      const picture = (u) => (kind === 'board' ? h('span', { class: 'look-board', ...(u.id ? { 'data-board': u.id } : { 'data-theme': currentTheme() }) }, h('i'))
        : kind === 'pieces' ? h('span', { class: 'look-board look-pieces' }, ...['king', 'knight'].map((p) => h('i', { style: { backgroundImage: u.id ? styleImage(u.id, p, 'white') : pieceImage(currentTheme(), p, 'white') } })))
          : h('span', { class: 'look-sound', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500ZM15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11"/></svg>' }));
      const buttons = options.map((u) => h('button', { class: `unlock ${u.open ? '' : 'locked'}`, 'data-unlock': u.id || `${kind}-own`, disabled: !u.open, 'aria-pressed': String((look()[kind] || '') === u.id), onclick: () => {
        chooseLook(kind, u.id);
        buttons.forEach((b, i) => { b.setAttribute('aria-pressed', String(options[i] === u)); if (options[i].open) b.lastChild.textContent = options[i] === u ? 'In use' : 'Unlocked'; });
        if (kind === 'sound') moveSound('e4');
      } }, picture(u), h('b', {}, u.name), h('small', {}, !u.open ? u.how : (look()[kind] || '') === u.id ? 'In use' : 'Unlocked')));
      return h('div', { class: 'card' }, h('h2', {}, name), h('p', { class: 'muted small' }, `${about} ${own.filter((u) => u.open).length} of ${own.length} unlocked.`), h('div', { class: 'unlocks' }, ...buttons));
    });
  }

  let tab = params.tab || 'now';
  async function show() {
    await syncSrsFromChapters();
    const { lines } = await loadLines();
    const [exams, r] = [await examOverview(lines), await loadRewards({ lines })];
    if (destroyed) return;
    const { milestones, data } = r;
    const fresh = freshCount(milestones);
    const stat = (n, label) => h('div', { class: 'stat' }, h('b', {}, String(n)), h('span', {}, label));
    const soon = unlockState(r).find((u) => !u.open && u.how.startsWith('Reach ') && !/week/.test(u.how));
    const ready = exams.find((e) => e.status.kind === 'ready');
    const PAGES = {
      now: () => [rankCard(r, soon), goalCard(r), weekCard(r), h('div', { class: 'card also-card' },
        ready ? alsoRow('award', 'Exam ready', ready.unit.name, { go: () => navigate('exam', { unit: ready.unit.id }) }) : '',
        alsoRow('ladder', 'The ladder', 'Beat the computer and it goes up 100', { value: String(nextRung(data.ladder)), go: () => navigate('ladder', { back: 'progress' }) }))],
      openings: () => [nextExam(exams),
        h('div', { class: 'card' }, h('h2', {}, 'What you know'), h('div', { class: 'stats four' },
          stat(data.lines, 'lines'), stat(data.cards.filter((c) => c.seen).length, 'moves'), stat(data.cards.filter(isStuck).length, 'lasting'), stat(exams.reduce((n, e) => n + e.status.level, 0), 'exams'))),
        h('div', { class: 'card' }, h('h2', {}, 'Openings'),
          h('p', { class: 'muted small' }, 'Three exams each: the first now, one a week later, one a month after that.'),
          h('div', { class: 'opening-badges' }, ...exams.map(badge)))],
      achievements: () => GROUPS.map((g) => { const own = milestones.filter((m) => m.group === g.id); return h('div', { class: 'card' }, h('h2', {}, g.name), h('p', { class: 'muted small' }, `${g.about} ${own.reduce((n, m) => n + m.reached, 0)} of ${own.reduce((n, m) => n + m.of, 0)} reached.`), ...own.map(milestone)); }),
      rewards: () => rewards(r),
    };
    const body = h('div', { class: 'progress-page' });
    const tabs = h('div', { class: 'chips page-tabs progress-tabs' }, ...TABS.map(([id, name]) => h('button', { class: 'chip', 'data-page': id, onclick: () => open(id) }, name)));
    function open(id) {
      tab = id;
      for (const b of tabs.children) { b.classList.toggle('active', b.dataset.page === id); b.setAttribute('aria-pressed', String(b.dataset.page === id)); }
      while (boards.length) boards.pop().destroy();
      clear(body).append(...PAGES[id]());
      window.scrollTo(0, 0);
      if (id === 'achievements' && freshCount(milestones)) { celebrate(50); sound('done'); markShown(); }
    }
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: leave }, params.back === 'drill' ? '‹ Drill' : '‹ Today')),
      h('div', { class: 'section-head' }, h('h2', {}, 'Progress')), tabs, body);
    if (fresh && !params.tab) tab = 'achievements';
    open(tab);
  }

  show().catch((e) => { if (!destroyed) clear(root).append(h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: leave }, '‹ Back')), h('div', { class: 'empty' }, e.message)); });
  return { destroy() { destroyed = true; for (const b of boards) b.destroy(); } };
}
