// Today tab: today's training step by step, the games of this week, the plan and the openings you
// are learning.
import { Chessground } from 'chessground';
import { h, clear } from '../ui.js';
import { dayKey, syncSrsFromChapters, reviewsToday, streakDays } from '../srs.js';
import { allGames, getSetting, setSetting } from '../db.js';
import { treeFromMoves, mainline } from '../pgn.js';
import { PATH, updatePath, unit as unitById } from '../path.js';
import { isLearned, lineProgress, loadLines, loadToday, newMoves } from '../course.js';
import { SIZES, activeDays, currentStage, daySteps, gameStep, planLine, progressOf, sizeOf, stageLines, weekStart } from '../plan.js';
import { loadState as loadPuzzleState } from '../puzzles.js';
import { syncGamesQuietly } from '../syncGames.js';
import { loadMistakes, readyMistakes } from '../mistakes.js';
import { LESSONS, nextLesson } from '../lessons.js';
import { playLesson } from './lesson.js';
import { richText } from '../glossary.js';
import '../puzzles.css';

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
  let home = false; // Today itself is on screen, not one of the pages behind it
  const close = () => { playing?.destroy(); playing = null; };

  const learn = (line, back = {}) => navigate('drill', { line: line.id, back: 'today', backTo: back });
  const openLesson = (lesson, exit = show) => { home = false; close(); playing = playLesson(root, lesson, { exit: () => { close(); exit(); }, open: (l) => openLesson(l, exit) }); };
  const puzzles = () => navigate('puzzles', { today: true, back: 'today' });

  // ---- Today's training ------------------------------------------------------------------

  // The steps of the day; the big button starts the first one that is left.
  function dayCard(data, { reviewLog, lessonsDone, puzzleState }) {
    const { lines, state, size, log, due, held, line } = data;
    const reviewed = reviewsToday(reviewLog);
    const did = log[dayKey(Date.now())] || {};
    const lesson = nextLesson(lessonsDone);
    const steps = daySteps({ plan: data, size, log, reviewed, lesson, lessonsDone });
    const left = steps.filter((s) => !s.done);
    const streak = streakDays(activeDays(reviewLog, log));
    const solved = did.puzzles || 0;
    const parts = {
      openings: {
        name: 'Openings', go: () => navigate('drill', { today: true, back: 'today' }),
        text: held ? `${count(due, 'move')} to review. New lines wait until fewer are due.`
          : [due ? `${count(due, 'move')} to review` : '', line ? `${due ? 'then a' : 'A'} new line: ${line.name}` : ''].filter(Boolean).join(', '),
        done: [reviewed ? `${count(reviewed, 'move')} played from memory` : '', did.lines ? `${count(did.lines, 'line')} learned` : ''].filter(Boolean).join(', ') || 'Nothing is due today',
      },
      lesson: { name: 'Fundamentals', go: () => openLesson(lesson), text: lesson ? `Lesson ${LESSONS.indexOf(lesson) + 1} of ${LESSONS.length}: ${lesson.name}` : '', done: 'Lesson finished' },
      puzzles: { name: 'Puzzles', go: puzzles, text: solved ? `${solved} of ${size.puzzles} done` : `${size.puzzles} puzzles at your level (${puzzleState.rating})`, done: `${count(solved, 'puzzle')} done` },
    };
    const started = left.length < steps.length || reviewed || solved;
    const another = !held && planLine(lines, state);
    return h('div', { class: 'card today-card' },
      h('h2', {}, left.length ? 'Your training for today' : 'Done for today'),
      h('p', { class: 'streak' }, streak > 1 ? `${streak} days in a row. ` : '', left.length ? `About ${size.name}.` : 'See you tomorrow. More is optional.'),
      h('div', { class: 'day-steps' }, ...steps.map((s, i) => {
        const p = parts[s.id];
        return h('button', { class: `row slim day-step ${s.done ? 'done' : ''}`, onclick: s.id === 'lesson' && s.done ? showCourse : p.go },
          h('span', { class: `lesson-num ${s.done ? 'done' : ''}`, 'aria-label': s.done ? 'Done' : '' }, s.done ? '✓' : String(i + 1)),
          h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, p.name), h('span', { class: 'row-sub' }, s.done ? p.done : p.text)),
          h('span', { class: 'chev' }, '›'));
      })),
      left.length ? h('div', { class: 'btnrow' }, h('button', { class: 'btn accent big', onclick: parts[left[0].id].go }, started ? 'Continue' : 'Start'))
        : h('div', { class: 'btnrow' },
          another ? h('button', { class: 'btn', onclick: () => learn(another) }, 'Learn another line') : '',
          h('button', { class: 'btn', onclick: puzzles }, 'More puzzles')));
  }

  // ---- This week's games -----------------------------------------------------------------

  function gamesCard(step, mistakes, unfinished, synced) {
    const resume = unfinished?.sans?.length && unitById(unfinished.opening);
    const play = h('button', { class: `btn ${step.kind === 'play' && !resume ? 'accent' : ''}`, onclick: () => navigate('play') }, 'Play the app');
    const text = {
      review: () => `Next: look at your last game${step.game.source === 'practice' ? '' : ` against ${step.game.myColor === 'white' ? step.game.black : step.game.white}`}. Where did the opening end, and what was the biggest mistake?`,
      mistakes: () => `Next: ${count(mistakes, 'position')} from your own games where you can find a better move.`,
      play: () => `Next: play a game of 10 minutes or more on your usual site${synced ? '. It appears here by itself' : ', then add your username in My Games'}. Or play one of your openings against the app.`,
      done: () => 'All games of this week are played and reviewed.',
    }[step.kind]();
    const main = {
      review: () => h('button', { class: 'btn accent', onclick: () => navigate('games', { game: step.game.id }) }, 'Review the game'),
      mistakes: () => h('button', { class: 'btn accent', onclick: () => navigate('mistakes', { back: 'today' }) }, 'Practise my mistakes'),
      play: () => (synced ? '' : h('button', { class: 'btn', onclick: () => navigate('games') }, 'My Games')),
      done: () => '',
    }[step.kind]();
    return h('div', { class: 'card week-card' }, h('h2', {}, `Games this week: ${step.played} of ${step.target}`),
      bar(Math.min(step.played, step.target), step.target),
      h('p', {}, resume ? `You have an unfinished game against the app: ${resume.name}.` : text),
      h('div', { class: 'btnrow' }, resume ? h('button', { class: 'btn accent', onclick: () => navigate('play', { resume: true }) }, 'Continue the game') : '', main, play));
  }

  // ---- The plan --------------------------------------------------------------------------

  function planSummary(lines) {
    const stages = stageLines(lines);
    const now = currentStage(stages);
    return h('div', { class: 'card' }, h('h2', {}, `Stage ${stages.indexOf(now) + 1} of ${stages.length}: ${now.stage.name}`),
      h('p', {}, `${now.stage.about} ${now.done} of ${count(now.lines.length, 'line')} learned.`), bar(now.done, now.lines.length),
      h('div', { class: 'btnrow' }, h('button', { class: 'btn', onclick: showPlan }, 'My plan')));
  }

  async function showPlan() {
    home = false;
    const { lines, state } = await loadLines();
    const [size, lessonsDone, puzzleState, log, games] = [sizeOf(await getSetting('planSize', 'normal')), await getSetting('lessonsDone', {}), await loadPuzzleState(), await getSetting('planLog', {}), await allGames()];
    const reviewLog = await getSetting('reviewLog', {});
    if (destroyed) return;
    const stages = stageLines(lines);
    const now = currentStage(stages);
    const next = planLine(lines, state);
    const sizes = h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Time for each training day' }, ...SIZES.map((s) => h('button', {
      class: `chip ${s === size ? 'active' : ''}`, role: 'radio', 'aria-checked': String(s === size), onclick: async () => { await setSetting('planSize', s.id); showPlan(); },
    }, s.name)));
    const since = weekStart();
    const days = Object.keys(activeDays(reviewLog, log)).filter((day) => new Date(`${day}T12:00`).getTime() >= since);
    const total = (kind) => days.reduce((n, day) => n + (log[day]?.[kind] || 0), 0);
    const stat = (n, label) => h('div', { class: 'stat' }, h('b', {}, String(n)), h('span', {}, label));
    const n = LESSONS.filter((l) => lessonsDone[l.id]).length;
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: show }, '‹ Today')),
      h('div', { class: 'section-head' }, h('h2', {}, 'My plan'), h('p', { class: 'section-idea' }, 'Openings first, puzzles every day, and a few slow games a week that you look at afterwards.')),
      h('div', { class: 'card' }, h('h2', {}, 'A training day'), sizes,
        h('ol', { class: 'plan-list' },
          h('li', {}, h('b', {}, 'Openings. '), `Review what is due, up to about ${size.reviews} moves, then learn one new line. If more is due, the new line waits.`),
          n < LESSONS.length ? h('li', {}, h('b', {}, 'Fundamentals. '), 'One short lesson, until you have done all eight.') : '',
          h('li', {}, h('b', {}, 'Puzzles. '), `${size.puzzles} at your level, half of them from your openings.`)),
        h('p', {}, h('b', {}, `${count(size.games, 'game')} a week. `), 'Ten minutes or more for each side. Review each one before you play the next.')),
      h('div', { class: 'card' }, h('h2', {}, 'This week'),
        h('div', { class: 'stats week-stats' }, stat(days.length, days.length === 1 ? 'day trained' : 'days trained'), stat(total('lines'), 'new lines'), stat(total('puzzles'), 'puzzles'), stat(games.filter((g) => (g.endTime || 0) >= since).length, 'games'))),
      h('div', { class: 'card' }, h('h2', {}, 'Opening stages'), ...stages.map((s, i) => h('div', { class: `plan-stage ${s === now ? 'now' : ''}` },
        h('span', { class: `lesson-num ${s.done === s.lines.length ? 'done' : ''}` }, s.done === s.lines.length ? '✓' : String(i + 1)),
        h('div', { class: 'row-main' }, h('b', {}, s.stage.name), h('div', { class: 'row-sub' }, s.stage.about), bar(s.done, s.lines.length),
          h('div', { class: 'row-sub' }, `${s.done} of ${count(s.lines.length, 'line')}${s === now && next ? `. Next: ${next.name}` : ''}`))))),
      progressCard(progressOf(games), puzzleState),
      h('div', { class: 'card' }, h('h2', {}, 'Opening fundamentals'),
        h('p', {}, 'Eight short lessons on how to play any opening, also when you don’t know the moves.'), bar(n, LESSONS.length),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn', onclick: showCourse }, 'All lessons'))));
    window.scrollTo(0, 0);
  }

  // Whether the training shows: what is measured, and how it changed.
  function progressCard({ opening, blunders }, puzzleState) {
    const row = (name, value, note) => h('div', { class: 'plan-measure' }, h('div', { class: 'row-main' }, h('b', {}, name), h('div', { class: 'row-sub' }, note)), h('b', { class: 'plan-value' }, value));
    const percent = (x) => `${Math.round(100 * x)}%`;
    const was = (m, show2) => (m.before === null ? '' : ` It was ${show2(m.before)} in the ${m.games} before.`);
    const few = (what) => `Needs at least 5 ${what}.`;
    return h('div', { class: 'card' }, h('h2', {}, 'Is it working?'),
      row('Openings', opening.now === null ? '–' : percent(opening.now), opening.now === null ? few('games in your openings') : `Your last ${opening.games} games in which you followed your lines at least as long as your opponent did.${was(opening, percent)}`),
      row('Big mistakes', blunders.now === null ? '–' : blunders.now.toFixed(1), blunders.now === null ? few('reviewed games') : `For each of your last ${blunders.games} reviewed games.${was(blunders, (x) => x.toFixed(1))}`),
      row('Puzzles', puzzleState.count ? String(puzzleState.rating) : '–', puzzleState.count < 10 ? 'Your puzzle rating settles after ten puzzles.' : `Your puzzle rating. It was ${puzzleState.start} after your first ten.`));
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

  async function showCourse() {
    home = false;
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
    await syncSrsFromChapters();
    const data = await loadToday();
    const [reviewLog, lessonsDone, unfinished, puzzleState, games] = [await getSetting('reviewLog', {}), await getSetting('lessonsDone', {}), await getSetting('practiceGame', null), await loadPuzzleState(), await allGames()];
    const mistakes = readyMistakes(await loadMistakes()).length;
    const synced = !!await getSetting('lastSync', 0);
    if (destroyed) return;
    const { lines, state } = data;
    const usable = PATH.filter((u) => lines.get(u.id).length);
    const started = usable.filter((u) => state[u.id]);
    const ahead = usable.filter((u) => !state[u.id]);
    clear(root).append(
      dayCard(data, { reviewLog, lessonsDone, puzzleState }),
      gamesCard(gameStep({ games, mistakes, size: data.size, log: data.log }), mistakes, unfinished, synced),
      planSummary(lines),
      h('div', { class: 'card' }, h('h2', {}, 'Openings you are learning'),
        ...started.map((u) => row(u, lines.get(u.id), state[u.id]))),
      ahead.length ? h('div', { class: 'card' }, h('h2', {}, 'Later in your plan'),
        h('p', { class: 'muted small' }, 'The plan gets to these by itself. You can start any of them now.'),
        ...ahead.map((u) => row(u, lines.get(u.id), null))) : '');
    home = true;
  }

  // One opening on the path: its plan and all its lines, and pausing.
  async function showOpening(id) {
    home = false;
    await syncSrsFromChapters();
    const { units, state, lines } = await loadLines();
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
          h('button', { class: 'btn', onclick: () => navigate('puzzles', { unit: id, back: 'today', backTo: { opening: id } }) }, 'Puzzles'),
          s ? h('button', { class: 'btn', onclick: () => change({ paused: !s.paused }) }, s.paused ? 'Resume' : 'Pause') : ''),
        s?.paused ? h('p', { class: 'muted small' }, 'Paused: no new lines and no reviews. Your progress is kept.') : ''),
      h('div', { class: 'card' }, planCard(u)),
      h('div', { class: 'card opening-lines' }, h('h2', {}, `Lines: ${lineCount(own)}`), bar(lineProgress(own).done, own.length),
        ...groups.flatMap((g) => [h('h3', {}, g), ...own.filter((l) => l.group === g).map(lineRow)])));
    window.scrollTo(0, 0);
  }

  if (params.opening) showOpening(params.opening); else if (params.course) showCourse(); else if (params.plan) showPlan(); else show();
  syncGamesQuietly().then((added) => { if (added && home && !destroyed) show(); });
  return { destroy() { destroyed = true; close(); }, busy: () => !!playing };
}
