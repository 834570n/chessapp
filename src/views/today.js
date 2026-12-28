// Today tab: today's session (reviews, then one whole new line), the openings you are learning,
// and what comes next.
import { Chessground } from 'chessground';
import { h, clear, toast } from '../ui.js';
import { syncSrsFromChapters, reviewsToday, streakDays } from '../srs.js';
import { getSetting } from '../db.js';
import { treeFromMoves, mainline } from '../pgn.js';
import { PATH, updatePath, nextUnit, unit as unitById } from '../path.js';
import { isLearned, lineProgress, loadLines, newMoves, todayPlan } from '../course.js';
import { loadMistakes, readyMistakes } from '../mistakes.js';
import { LESSONS, nextLesson } from '../lessons.js';
import { playLesson } from './lesson.js';
import { richText } from '../glossary.js';

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const bar = (seen, total) => h('div', { class: 'progress' }, h('div', { style: { width: `${total ? (100 * seen) / total : 0}%` } }));
const sideDot = (u) => h('span', { class: `side-dot ${u.side}`, title: u.side === 'white' ? 'You play White' : 'You play Black' });

// The board for an opening's plan: the position with arrows, seen from your side.
export function planPosition(u) {
  const end = mainline(treeFromMoves(u.plan.moves.split(' '))).at(-1);
  return {
    fen: end.fen, orientation: u.side, lastMove: [end.uci.slice(0, 2), end.uci.slice(2, 4)],
    drawable: { autoShapes: u.plan.shapes.map(([orig, dest, brush]) => ({ orig, dest: dest || undefined, brush })) },
  };
}

function planCard(u) {
  const host = h('div', { class: 'plan-board' });
  queueMicrotask(() => {
    if (!host.isConnected) return;
    const board = planPosition(u);
    Chessground(host, { ...board, viewOnly: true, coordinates: false, drawable: { ...board.drawable, enabled: false } });
  });
  return h('div', { class: 'plan-card' }, host, h('div', {}, h('h3', {}, `The plan: ${u.name}`), h('p', {}, ...richText(u.plan.text))));
}

export function todayView(root, params, navigate) {
  let destroyed = false;
  let playing = null; // the lesson on screen
  const close = () => { playing?.destroy(); playing = null; };

  async function load() {
    await syncSrsFromChapters();
    const path = await loadLines();
    return { ...path, plan: todayPlan(path), log: await getSetting('reviewLog', {}) };
  }

  const learn = (line, back = {}) => navigate('drill', { line: line.id, back: 'today', backTo: back });

  async function begin(id) {
    await updatePath(id, { paused: false });
    toast(`Started: ${unitById(id).name}`);
    show();
  }

  function heroCard({ plan, state, lines, log }) {
    const doneToday = reviewsToday(log);
    const streak = streakDays(log);
    const next = nextUnit(state);
    const { reviews, line } = plan;
    const due = reviews.reduce((n, r) => n + r.due.length, 0);
    const box = h('div', { class: 'card today-card' },
      h('h2', {}, due || line ? (doneToday ? 'Another session' : 'Your session for today') : 'All done for now'),
      doneToday ? h('p', { class: 'ok' }, `✓ ${count(doneToday, 'move')} played from memory today${streak > 1 ? `, ${streak} days in a row` : ''}. More is optional.`) : streak ? h('p', { class: 'streak' }, `${count(streak, 'day')} in a row. Practise today to keep it going.`) : '');
    if (due || line) {
      box.append(h('p', { class: 'today-parts' }, [due ? `${count(due, 'move')} to review` : '', line ? '1 new line' : ''].filter(Boolean).join(' · ')));
      if (line) {
        const { done, total } = lineProgress(lines.get(line.unit));
        box.append(h('p', {}, h('b', {}, line.name)), h('p', { class: 'muted' }, `${unitById(line.unit).name}, line ${done + 1} of ${total}. ${line.summary}`));
      }
      box.append(h('div', { class: 'btnrow' },
        h('button', { class: 'btn accent big', onclick: () => navigate('drill', { today: true, back: 'today' }) }, 'Start'),
        due && line ? h('button', { class: 'btn', onclick: () => learn(line) }, 'Just the new line') : ''));
    } else box.append(h('p', {}, 'Nothing is due, and you have learned every line of the openings you started.'));
    // Another opening is offered once the lines to start with are known.
    const basics = [...lines].filter(([id]) => state[id] && !state[id].paused).flatMap(([, l]) => l).filter((l) => l.group === 'Start here');
    if (!line || basics.every(isLearned)) {
      box.append(h('div', { class: 'today-next' },
        h('p', {}, next ? `Ready for something new? Next on your path: ${next.name}. ${next.when}.` : 'You have started every opening on the path.'),
        next ? h('div', { class: 'btnrow' }, h('button', { class: 'btn', onclick: () => begin(next.id) }, `Start ${next.name}`)) : ''));
    }
    return box;
  }

  const lineCount = (lines) => { const { done, total } = lineProgress(lines); return `${done} of ${count(total, 'line')} learned`; };

  const row = (u, lines, s) => {
    const { done, total } = lineProgress(lines);
    return h('button', { class: `row slim path-row ${s?.paused ? 'paused' : ''}`, onclick: () => showOpening(u.id) },
      sideDot(u),
      h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, u.name), h('span', { class: 'row-sub' }, s ? (s.paused ? 'Paused' : lineCount(lines)) : `${u.when} · ${count(total, 'line')}`), s && !s.paused ? bar(done, total) : ''),
      h('span', { class: 'chev' }, '›'));
  };

  // ---- Fundamentals course ---------------------------------------------------------------

  const openLesson = (lesson, exit = show) => { close(); playing = playLesson(root, lesson, { exit: () => { close(); exit(); }, open: (l) => openLesson(l, exit) }); };

  function courseCard(done) {
    const lesson = nextLesson(done);
    const n = LESSONS.filter((l) => done[l.id]).length;
    return h('div', { class: 'card' }, h('h2', {}, 'Opening fundamentals'),
      lesson ? h('p', {}, h('b', {}, `Lesson ${LESSONS.indexOf(lesson) + 1}: ${lesson.name}. `), lesson.summary) : h('p', {}, 'Course finished. Repeat a lesson whenever you like.'),
      bar(n, LESSONS.length),
      h('div', { class: 'btnrow' },
        lesson ? h('button', { class: 'btn accent', onclick: () => openLesson(lesson) }, n ? 'Next lesson' : 'Start the course') : '',
        h('button', { class: 'btn', onclick: showCourse }, 'All lessons')));
  }

  function playCard(unfinished) {
    const resume = unfinished?.sans?.length && unitById(unfinished.opening);
    return h('div', { class: 'card' }, h('h2', {}, 'Play a practice game'),
      h('p', {}, resume ? `You have an unfinished game: ${resume.name}.` : 'Use your opening in a real game against the app, at your level.'),
      h('div', { class: 'btnrow' },
        resume ? h('button', { class: 'btn accent', onclick: () => navigate('play', { resume: true }) }, 'Continue') : '',
        h('button', { class: `btn ${resume ? '' : 'accent'}`, onclick: () => navigate('play') }, resume ? 'New game' : 'Play')));
  }

  function mistakesCard(n) {
    return n ? h('div', { class: 'card' }, h('h2', {}, 'From your own games'),
      h('p', {}, `${count(n, 'position')} where you can find a better move than the one you played.`),
      h('div', { class: 'btnrow' }, h('button', { class: 'btn accent', onclick: () => navigate('mistakes', { back: 'today' }) }, 'Practise my mistakes'))) : '';
  }

  async function showCourse() {
    const done = await getSetting('lessonsDone', {});
    if (destroyed) return;
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: show }, '‹ Today')),
      h('div', { class: 'section-head' }, h('h2', {}, 'Opening fundamentals'), h('p', { class: 'section-idea' }, 'Eight short lessons on how to play any opening, also when you don’t know the moves.')),
      h('div', { class: 'card' }, ...LESSONS.map((l, i) => h('button', { class: 'row slim path-row', onclick: () => openLesson(l, showCourse) },
        h('span', { class: `lesson-num ${done[l.id] ? 'done' : ''}`, 'aria-label': done[l.id] ? 'Finished' : '' }, done[l.id] ? '✓' : String(i + 1)),
        h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, l.name), h('span', { class: 'row-sub' }, l.summary)),
        h('span', { class: 'chev' }, '›')))));
    window.scrollTo(0, 0);
  }

  async function show() {
    const data = await load();
    const lessonsDone = await getSetting('lessonsDone', {});
    const unfinished = await getSetting('practiceGame', null);
    const mistakes = readyMistakes(await loadMistakes()).length;
    if (destroyed) return;
    const { lines, state } = data;
    const usable = PATH.filter((u) => lines.get(u.id).length);
    const started = usable.filter((u) => state[u.id]);
    const ahead = usable.filter((u) => !state[u.id]);
    clear(root).append(
      heroCard(data),
      mistakesCard(mistakes),
      courseCard(lessonsDone),
      playCard(unfinished),
      h('div', { class: 'card' }, h('h2', {}, 'Openings you are learning'),
        ...started.map((u) => row(u, lines.get(u.id), state[u.id]))),
      ahead.length ? h('div', { class: 'card' }, h('h2', {}, 'Later on your path'),
        h('p', { class: 'muted small' }, 'These stay out of your sessions until you start them. You can start any of them now.'),
        ...ahead.map((u) => row(u, lines.get(u.id), null))) : '');
  }

  // One opening on the path: its plan and all its lines, and pausing.
  async function showOpening(id) {
    const { units, state, lines } = await load();
    if (destroyed) return;
    const u = unitById(id);
    const entry = units.get(id);
    const own = lines.get(id);
    const s = state[id];
    const next = own.find((l) => !isLearned(l));
    const due = entry.cards.some((c) => c.seen && c.due <= Date.now());
    const change = async (c) => { await updatePath(id, c); showOpening(id); };
    const go = async () => {
      if (!s || s.paused) await updatePath(id, { paused: false });
      navigate('drill', { unit: id, back: 'today', backTo: { opening: id } });
    };
    const groups = [...new Set(own.map((l) => l.group))];
    const lineRow = (l) => {
      const left = newMoves(l);
      const started = left && l.own.length - left > 2 && left < l.own.length;
      return h('button', { class: 'row slim path-row', onclick: () => learn(l, { opening: id }) },
        h('span', { class: `lesson-num ${left ? '' : 'done'}`, 'aria-label': left ? '' : 'Learned' }, left ? String(own.indexOf(l) + 1) : '✓'),
        h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, l.name), h('span', { class: 'row-sub' }, started ? `${count(left, 'new move')}. ${l.summary}` : l.summary)),
        h('span', { class: 'chev' }, '›'));
    };
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: show }, '‹ Today')),
      h('div', { class: 'section-head' }, h('h2', {}, sideDot(u), ` ${u.name}`), h('div', { class: 'muted' }, `${u.when}.`),
        h('div', { class: 'btnrow' },
          next || due ? h('button', { class: 'btn accent', onclick: go }, s?.paused ? 'Resume and practise' : !s ? 'Start learning' : due ? 'Practise now' : 'Learn the next line') : '',
          u.guide ? h('button', { class: 'btn', onclick: () => navigate('study', { guide: u.guide, back: 'today' }) }, 'Read the guide') : '',
          entry.chapterIds.length ? h('button', { class: 'btn', onclick: () => navigate('play', { opening: id }) }, 'Play it') : '',
          s ? h('button', { class: 'btn', onclick: () => change({ paused: !s.paused }) }, s.paused ? 'Resume' : 'Pause') : ''),
        s?.paused ? h('p', { class: 'muted small' }, 'Paused: no new lines and no reviews. Your progress is kept.') : ''),
      h('div', { class: 'card' }, planCard(u)),
      h('div', { class: 'card opening-lines' }, h('h2', {}, `Lines: ${lineCount(own)}`), bar(lineProgress(own).done, own.length),
        ...groups.flatMap((g) => [h('h3', {}, g), ...own.filter((l) => l.group === g).map(lineRow)])));
    window.scrollTo(0, 0);
  }

  if (params.opening) showOpening(params.opening); else if (params.course) showCourse(); else show();
  return { destroy() { destroyed = true; close(); }, busy: () => !!playing };
}
