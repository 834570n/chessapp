// Today tab: today's training step by step, the games of this week, the plan and the openings you
// are learning.
import { Chessground } from '../chessboard.js';
import { h, clear } from '../ui.js';
import { dayKey, syncSrsFromChapters, reviewsToday, streakDays } from '../srs.js';
import { allGames, getSetting, setSetting } from '../db.js';
import { treeFromMoves, mainline } from '../pgn.js';
import { PATH, updatePath, unit as unitById } from '../path.js';
import { addOpenings } from '../training.js';
import { isLearned, lineProgress, lineSteps, loadLines, loadToday, newMoves } from '../course.js';
import { SIZES, activeDays, currentStage, gameStep, isSlow, planLine, progressOf, sizeOf, stageLines, weekStart } from '../plan.js';
import { loadState as loadPuzzleState } from '../puzzles.js';
import { levelText, loadVision, visionDaily } from '../vision.js';
import { syncGamesQuietly } from '../syncGames.js';
import { checkpoint, markSeen, waitingCheckpoints } from '../checkpoints.js';
import { loadOngoing, refreshOngoing, timeLeft, toMove } from '../ongoing.js';
import { loadMistakes, readyMistakes } from '../mistakes.js';
import { LESSONS, nextLesson } from '../lessons.js';
import { playLesson, stepPosition } from './lesson.js';
import { richText } from '../glossary.js';
import { daySoFar, firstTimeToday, nextStep } from '../nextStep.js';
import { celebrate, sound, weekStrip } from '../feel.js';
import { lessonStep, unfinishedLine } from '../unfinished.js';
import { STEP_SIGNS } from '../art/index.js';
import { SIDES, sideHead, sideTag } from '../side.js';
import { alsoRow } from './alsoRow.js';
import { examStatus, loadExams } from '../exams.js';
import { progressLine } from './progress.js';
import '../puzzles.css';

const lineTitle = (line) => (line.imported ? line.name : `${unitById(line.unit).name}: ${line.name}`);
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const bar = (seen, total) => h('div', { class: 'progress' }, h('div', { style: { width: `${total ? (100 * seen) / total : 0}%` } }));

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
  let go = params.go || null; // the step to start at once
  let home = false; // Today itself is on screen, not one of the pages behind it
  const close = () => { playing?.destroy(); playing = null; };

  const learn = (line, back = {}, more = {}) => navigate('drill', { line: line.id, back: 'today', backTo: back, ...more });
  const onward = async () => { const step = await nextStep(); return step && { name: step.name, go: () => navigate('today', { go: step.id }) }; };
  const openLesson = async (lesson, exit = show) => { const at = await lessonStep(lesson); if (destroyed) return; home = false; close(); playing = playLesson(root, lesson, { exit: () => { close(); exit(); }, open: (l) => openLesson(l, exit), at, onward: exit === show ? onward : undefined }); };
  const puzzles = () => navigate('puzzles', { today: true, back: 'today', onward: true });

  // ---- Today's training ------------------------------------------------------------------

  // The steps of the day; the big button starts the first one that is left.
  function dayCard(data, { steps, reviewLog, lessonsDone, puzzleState, vision, halfway, lessonAt }) {
    const { lines, state, training, size, log, due, held, line } = data;
    const reviewed = reviewsToday(reviewLog);
    const did = log[dayKey(Date.now())] || {};
    const lesson = nextLesson(lessonsDone);
    const left = steps.filter((s) => !s.done);
    const days = activeDays(reviewLog, log);
    const streak = streakDays(days);
    const solved = did.puzzles || 0;
    const today = (more = {}) => navigate('drill', { today: true, back: 'today', onward: true, ...more });
    // short: the label in the row of steps; name and text: the headline when it is the next step.
    const parts = {
      reviews: {
        short: 'Reviews', name: 'Review your openings', go: () => today({ reviews: true }),
        text: `${count(due, 'move')} to play from memory${held ? '. New lines wait until fewer are due' : ''}.`,
        done: reviewed ? `${count(reviewed, 'move')} played from memory` : 'nothing is due today',
      },
      line: {
        short: 'New line', name: 'Learn a new line', go: () => (line && !due ? today() : line ? learn(line, {}, { onward: true }) : training.openings.length ? showOpening(training.openings[0]) : showPlan()),
        text: line ? lineTitle(line) : '', done: `${count(did.lines || 0, 'line')} learned`,
      },
      ...(halfway ? { line: { short: 'New line', name: 'Finish your line', go: () => learn(halfway, {}, { onward: true, resume: true }), text: `${lineTitle(halfway)}. You go on where you left off.`, done: `${count(did.lines || 0, 'line')} learned` } } : {}),
      lesson: { short: 'Lesson', name: lesson?.name || 'Fundamentals', go: () => openLesson(lesson), text: lesson ? `Fundamentals, lesson ${LESSONS.indexOf(lesson) + 1} of ${LESSONS.length}.${lessonAt ? ` You are at step ${lessonAt + 1} of ${lesson.steps.length}.` : ''}` : '', done: 'finished' },
      puzzles: { short: 'Puzzles', name: `Solve ${size.puzzles} puzzles`, go: puzzles, text: solved ? `${solved} of ${size.puzzles} done.` : `At your level, ${puzzleState.rating}.`, done: `${count(solved, 'puzzle')} done` },
      vision: { short: 'Vision', name: 'See it without a board', go: () => navigate('vision', { today: true, back: 'today', onward: true }), text: `Visualization: ${levelText(vision, 'follow')}.`, done: 'set finished' },
    };
    if (go) { const step = left.find((s) => s.id === go); go = null; if (step) { parts[step.id].go(); return null; } }
    const started = steps.some((s) => s.done && s.id !== 'reviews') || reviewed || solved; // nothing due is not a start
    const another = !held && planLine(lines, state, training.stages);
    const next = left[0];
    const minutes = parseInt(size.name, 10) + (data.vision ? 4 : 0);
    const kicker = [streak > 1 ? `${streak}-day streak` : '', !left.length ? '' : started ? `${steps.length - left.length} of ${steps.length} done` : `Today, about ${minutes} minutes`];
    return h('div', { class: `card today-card ${left.length ? '' : 'complete'}` },
      h('div', { class: 'today-top' }, h('div', { class: 'today-say' },
        h('p', { class: 'streak' }, kicker.filter(Boolean).join(' · ') || 'Today'),
        h('h2', {}, next ? parts[next.id].name : 'Done for today'),
        h('p', { class: 'today-text' }, next ? parts[next.id].text : 'See you tomorrow. More is optional.')), nextBoard(next?.id, halfway || line, lesson, state)),
      next ? h('div', { class: 'btnrow' }, h('button', { class: 'btn accent big', onclick: parts[next.id].go }, started || (next.id === 'line' && halfway) || (next.id === 'lesson' && lessonAt) ? 'Continue' : 'Start'))
        : h('div', { class: 'btnrow' },
          another ? h('button', { class: 'btn', onclick: () => learn(another) }, 'Learn another line') : '',
          h('button', { class: 'btn', onclick: puzzles }, 'More puzzles')),
      h('div', { class: 'day-steps' }, ...steps.map((s) => {
        const p = parts[s.id];
        return h('button', {
          class: `day-step ${s.done ? 'done' : ''} ${s === next ? 'now' : ''}`, 'data-step': s.id, title: p.name,
          'aria-label': `${p.short}: ${s.done ? p.done : p.name}`, onclick: s.id === 'lesson' && s.done ? showCourse : p.go,
        },
        h('span', { class: `step-tile step-${s.id}`, html: STEP_SIGNS[s.id] }), s.done ? h('span', { class: 'step-check', html: STEP_SIGNS.check }) : '', h('span', { class: 'step-name' }, p.short));
      })),
      weekStrip(days));
  }

  // The position you train next, from your side: where the new line leads, the lesson's first question, or an empty
  // board for the work without one.
  function nextBoard(id, line, lesson, state) {
    const first = PATH.find((u) => state[u.id] && !state[u.id].paused) || PATH[0];
    const opening = () => { const { fen, orientation, lastMove } = planPosition(line ? unitById(line.unit) : first); return { fen, orientation, lastMove }; };
    let at;
    if (id === 'vision') at = { fen: '8/8/8/8/8/8/8/8', orientation: 'white' };
    else if (id === 'lesson' && lesson) { const { fen, lastMove } = stepPosition(lesson.steps[0]); at = { fen, lastMove, orientation: lesson.steps[0].side || 'white' }; } else if (id === 'line' && line) { const end = lineSteps(line).at(-1); at = { fen: end.fen, lastMove: [end.from, end.to], orientation: line.side }; } else at = opening();
    const host = h('div', { class: 'today-board', 'aria-hidden': 'true' });
    queueMicrotask(() => { if (host.isConnected) Chessground(host, { ...at, viewOnly: true, coordinates: false, animation: { enabled: false } }); });
    return host;
  }

  // ---- The rest: one short line each -------------------------------------------------------

  function gamesRow(step, mistakes, unfinished) {
    const value = `${step.played} of ${step.target}`;
    const line = (title, text, go) => alsoRow('games', title, text, { value, go, cls: 'also-games' });
    const resume = unfinished?.sans?.length && (unfinished.ladder ? `Against the computer, ${unfinished.ladder}` : unitById(unfinished.opening) && `Against the app: ${unitById(unfinished.opening).name}`);
    if (resume) return line('Finish your game', resume, () => navigate('play', { resume: true }));
    if (step.kind === 'review') {
      const g = step.game;
      return line('Review your last game', g.source === 'practice' ? (g.ladder ? `Against the computer, ${g.ladder}` : 'Where did the opening end?') : `Against ${g.myColor === 'white' ? g.black : g.white}`, () => navigate('games', { game: g.id }));
    }
    if (step.kind === 'mistakes') return line('Practise your mistakes', `${count(mistakes, 'position')} from your own games`, () => navigate('mistakes', { back: 'today' }));
    if (step.kind === 'done') return line('Games this week', 'All played and reviewed', () => navigate('games'));
    return line('Play a slow game', 'On your usual site, or the ladder here', () => navigate('ladder', { back: 'today' }));
  }

  // Correspondence games still being played. The app never looks into them: no help from an engine.
  function ongoingRow(games) {
    if (!games.length) return '';
    const mine = toMove(games);
    const next = mine[0];
    return alsoRow('mail', 'Correspondence', next ? `Your move against ${next.opponent}${next.moveBy ? `, ${timeLeft(next.moveBy)}` : ''}` : 'Your opponents are to move',
      { value: next ? `${mine.length} of ${games.length}` : String(games.length), cls: 'also-ongoing', ...(next ? { href: next.url } : { go: () => navigate('games') }) });
  }

  // ---- Checkpoints -----------------------------------------------------------------------

  const KINDS = { week: 'Weekly checkpoint', month: 'Monthly checkpoint' };

  const checkpointRows = (waiting) => waiting.map((kind) => alsoRow(kind === 'month' ? 'month' : 'report', KINDS[kind], 'See whether your training works', { go: () => showCheckpoint(kind), cls: 'also-checkpoint' }));

  async function checkpointData() {
    return { reviewLog: await getSetting('reviewLog', {}), log: await getSetting('planLog', {}), games: await allGames(), puzzleState: await loadPuzzleState() };
  }

  async function showCheckpoint(kind, exit = show) {
    home = false;
    const c = checkpoint(kind, await checkpointData(), sizeOf(await getSetting('planSize', 'normal')));
    await markSeen(c.period);
    if (destroyed) return;
    const last = kind === 'week' ? 'the week before' : 'the month before';
    const row = (name, now, before, note = '') => h('div', { class: 'plan-measure' },
      h('div', { class: 'row-main' }, h('b', {}, name), h('div', { class: 'row-sub' }, [note, before === null ? '' : `${before} ${last}`].filter(Boolean).join('. '))),
      h('b', { class: 'plan-value' }, now === null ? '–' : String(now)));
    const show2 = (x, how) => (x === null ? null : how(x));
    const percent = (x) => `${Math.round(100 * x)}%`;
    const fixed = (x) => x.toFixed(1);
    const go = { games: ['My Games', () => navigate('games')], report: ['Where I go wrong', () => navigate('games', { tab: 'report' })], mistakes: ['Practise my mistakes', () => navigate('mistakes', { back: 'today' })], puzzles: ['Puzzles', puzzles] };
    const { now, before } = c;
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: exit }, exit === show ? '‹ Today' : '‹ My plan')),
      h('div', { class: 'section-head' }, h('h2', {}, KINDS[kind]), h('p', { class: 'section-idea' }, `${c.period.name}.`)),
      h('div', { class: 'card' }, h('h2', {}, kind === 'week' ? 'For this week' : 'For this month'),
        ...(c.advice.length ? c.advice.map((a) => h('div', { class: 'checkpoint-advice' }, h('p', {}, a.text), a.go ? h('button', { class: 'btn small', onclick: go[a.go][1] }, go[a.go][0]) : ''))
          : [h('p', {}, 'You are on track. Carry on as you are.')])),
      h('div', { class: 'card' }, h('h2', {}, 'What you did'),
        row('Days trained', now.days, before.days), row('Moves reviewed', now.moves, before.moves), row('New lines', now.lines, before.lines), row('Puzzles', now.puzzles, before.puzzles), row('Visualization sets', now.vision, before.vision),
        row('Slow games', now.slow, before.slow, now.unreviewed ? `${now.unreviewed} not reviewed yet` : ''),
        now.correspondence || before.correspondence ? row('Correspondence games finished', now.correspondence, before.correspondence) : ''),
      h('div', { class: 'card' }, h('h2', {}, 'Is it working?'),
        row('Followed your lines', show2(now.opening, percent), show2(before.opening, percent), now.opening === null ? 'Too few games to say' : 'Games in which you did not leave them first'),
        row('Big mistakes', show2(now.blunders, fixed), show2(before.blunders, fixed), now.blunders === null ? 'Too few reviewed games to say' : 'For each reviewed game'),
        row('Puzzle rating', now.rating, before.rating, now.rating === null ? 'Solve some puzzles first' : '')));
    window.scrollTo(0, 0);
  }

  // ---- The plan --------------------------------------------------------------------------

  function planRow({ lines, training }) {
    const stages = stageLines(lines, training.stages);
    const now = currentStage(stages);
    if (!now) return alsoRow('plan', 'My plan', 'Pick an opening to learn', { go: showPlan });
    return alsoRow('plan', 'My plan', `Stage ${stages.indexOf(now) + 1}: ${now.stage.name}`, { value: `${now.done} of ${now.lines.length}`, go: showPlan });
  }

  async function showPlan() {
    home = false;
    const { lines, state, training } = await loadLines();
    const [size, lessonsDone, puzzleState, log, games] = [sizeOf(await getSetting('planSize', 'normal')), await getSetting('lessonsDone', {}), await loadPuzzleState(), await getSetting('planLog', {}), await allGames()];
    const [reviewLog, daily] = [await getSetting('reviewLog', {}), await visionDaily()];
    if (destroyed) return;
    const stages = stageLines(lines, training.stages);
    const now = currentStage(stages);
    const next = planLine(lines, state, training.stages);
    const usable = PATH.filter((u) => lines.get(u.id).length);
    const started = usable.filter((u) => state[u.id]);
    const ahead = usable.filter((u) => !state[u.id] && training.openings.includes(u.id));
    const more = usable.filter((u) => !state[u.id] && !training.openings.includes(u.id)); // in the catalogue, not chosen
    const bySide = (units) => SIDES.flatMap((side) => { const some = units.filter((u) => u.side === side); return some.length ? [sideHead(side), ...some.map((u) => row(u, lines.get(u.id), state[u.id]))] : []; });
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
      h('div', { class: 'section-head' }, h('h2', {}, 'My plan'), h('p', { class: 'section-idea' }, 'Openings first, puzzles every day, slow games you look at afterwards, and a checkpoint every week and month.')),
      h('div', { class: 'card' }, h('h2', {}, 'A training day'), sizes,
        h('ol', { class: 'plan-list' },
          h('li', {}, h('b', {}, 'Review. '), `Play what is due from memory, up to about ${size.reviews} moves.`),
          h('li', {}, h('b', {}, 'New line. '), 'Learn one, unless more reviews are due than fit in a day.'),
          n < LESSONS.length ? h('li', {}, h('b', {}, 'Fundamentals. '), 'One short lesson, until you have done all eight.') : '',
          h('li', {}, h('b', {}, 'Puzzles. '), `${size.puzzles} at your level, half of them from games that began with your openings.`),
          daily ? h('li', {}, h('b', {}, 'Visualization. '), 'A few minutes without the board, towards playing blindfold.') : ''),
        h('p', {}, h('b', {}, `${count(size.games, 'game')} a week. `), 'Ten minutes or more for each side. Review each one before you play the next.'),
        h('p', {}, h('b', {}, 'Correspondence games. '), 'Make your moves outside this time, without an engine. Review each game when it is over.')),
      h('div', { class: 'card' }, h('h2', {}, 'This week'),
        h('div', { class: 'stats week-stats' }, stat(days.length, days.length === 1 ? 'day trained' : 'days trained'), stat(total('lines'), 'new lines'), stat(total('puzzles'), 'puzzles'), stat(games.filter((g) => (g.endTime || 0) >= since && isSlow(g)).length, 'slow games'))),
      h('div', { class: 'card' }, h('h2', {}, 'Checkpoints'), h('p', {}, 'The last full week and month, next to the ones before. A new one is ready each Monday and on the first of the month.'),
        h('div', { class: 'btnrow' }, ...Object.entries(KINDS).map(([kind, name]) => h('button', { class: 'btn', onclick: () => showCheckpoint(kind, showPlan) }, name)))),
      h('div', { class: 'card' }, h('h2', {}, 'Opening stages'), ...stages.map((s, i) => h('div', { class: `plan-stage ${s === now ? 'now' : ''}` },
        h('span', { class: `lesson-num ${s.done === s.lines.length ? 'done' : ''}` }, s.done === s.lines.length ? '✓' : String(i + 1)),
        h('div', { class: 'row-main' }, h('b', {}, s.stage.name), h('div', { class: 'row-sub' }, s.stage.about), bar(s.done, s.lines.length),
          h('div', { class: 'row-sub' }, `${s.done} of ${count(s.lines.length, 'line')}${s === now && next ? `. Next: ${next.name}` : ''}`))))),
      h('div', { class: 'card' }, h('h2', {}, 'Openings you are learning'), ...bySide(started)),
      ahead.length ? h('div', { class: 'card' }, h('h2', {}, 'Later in your plan'),
        h('p', { class: 'muted small' }, 'The plan gets to these by itself. You can start any of them now.'),
        ...bySide(ahead)) : '',
      more.length ? h('div', { class: 'card more-openings' }, h('h2', {}, 'More openings'),
        h('p', { class: 'muted small' }, 'Not in your plan. Open one to add it.'),
        ...bySide(more)) : '',
      h('div', { class: 'card' }, h('h2', {}, 'Your own lines'), h('p', {}, 'Learn lines from a Lichess study, a PGN file or pasted moves. They come before the rest of your plan.'),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn', onclick: () => navigate('import', { back: 'today', backTo: { plan: true } }) }, 'Bring my lines'))),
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
    const ongoing = await loadOngoing();
    const progress = await progressLine({ lines: data.lines, games });
    const waiting = waitingCheckpoints({ reviewLog, log: data.log, games, puzzleState }, await getSetting('checkpointsSeen', {}));
    const steps = await daySoFar(data);
    const [halfway, lessonAt] = [await unfinishedLine(data.lines), await lessonStep(nextLesson(lessonsDone))];
    if (destroyed) return;
    const day = dayCard(data, { steps, reviewLog, lessonsDone, puzzleState, vision: await loadVision(), halfway, lessonAt });
    if (!day) return; // a step of it has opened instead
    if (day.matches('.complete') && firstTimeToday()) { celebrate(70); sound('perfect'); }
    clear(root).append(h('div', { class: 'today' }, day, h('div', { class: 'card also-card' },
      halfway && steps.find((s) => !s.done)?.id !== 'line' ? alsoRow('line', 'Finish your line', lineTitle(halfway), { go: () => learn(halfway, {}, { resume: true }), cls: 'also-line' }) : '',
      ...checkpointRows(waiting),
      gamesRow(gameStep({ games, mistakes, size: data.size, log: data.log }), mistakes, unfinished),
      ongoingRow(ongoing),
      alsoRow('award', 'Progress', progress.text, { value: progress.value, go: () => navigate('progress'), cls: 'also-progress' }),
      planRow(data))));
    home = true;
  }

  // One opening on the path: its plan and all its lines, and pausing.
  async function showOpening(id) {
    home = false;
    await syncSrsFromChapters();
    const { units, state, lines } = await loadLines();
    const exam = examStatus(lines.get(id), (await loadExams())[id]);
    if (destroyed) return;
    const u = unitById(id);
    const entry = units.get(id);
    const own = lines.get(id);
    const s = state[id];
    const next = own.find((l) => !isLearned(l));
    const due = entry.cards.some((c) => c.seen && c.due <= Date.now());
    const change = async (c) => { await updatePath(id, c); showOpening(id); };
    const go = async () => {
      await addOpenings([id]);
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
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: showPlan }, '‹ My plan')),
      h('div', { class: 'section-head' }, h('h2', {}, u.name), h('div', {}, sideTag(u.side)), h('div', { class: 'muted' }, `${u.when}.`),
        h('div', { class: 'btnrow' },
          next || due ? h('button', { class: 'btn accent', onclick: go }, s?.paused ? 'Resume and practise' : !s ? 'Start learning' : due ? 'Practise now' : 'Learn the next line') : '',
          exam.kind === 'ready' ? h('button', { class: 'btn', onclick: () => navigate('exam', { unit: id, back: 'today', backTo: { opening: id } }) }, 'Take the exam') : '',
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
  syncGamesQuietly().then(async (added) => { if ((await refreshOngoing() || added) && home && !destroyed) show(); });
  return { destroy() { destroyed = true; close(); }, busy: () => !!playing };
}
