// Drill tab: review what is due and learn new lines, for any opening. Both are played as whole
// lines (line.js). Trouble spots are drilled one position at a time.
import { rewardNote } from './rewardNote.js';
import { withoutPlans } from '../spoilers.js';
import { Chess } from 'chess.js';
import { playBoard } from '../playBoard.js';
import { h, clear, toast } from '../ui.js';
import { grade, syncSrsFromChapters, cardMoves, troubleSpots, noteMistake, logReview, reviewsToday, streakDays } from '../srs.js';
import { allSrs, putSrs, getSetting, setSetting } from '../db.js';
import { fenKey } from '../pgn.js';
import { DrillSession } from '../session.js';
import { guideNotes } from '../guideDrills.js';
import { loadGuides } from '../guides.js';
import { engine } from '../engine.js';
import { whyWrong } from '../why.js';
import { isPromotion, pickPromotion } from '../promotion.js';
import { section } from '../openingMap.js';
import { loadSectionIndex, sectionChapterIds } from '../sectionIndex.js';
import { pathReviews, unit as unitById } from '../path.js';
import { isLearned, learnedLines, lineProgress, loadLines, loadMoveNotes, loadToday, nextLine, noteFor, reviewLines } from '../course.js';
import { loadSize, logPlan, planLine } from '../plan.js';
import { bestRace, playable } from '../challenge.js';
import { nextStep } from '../nextStep.js';
import { loadLadder, nextRung } from '../ladder.js';
import { alsoRow } from './alsoRow.js';
import { playLines } from './line.js';
import { richText } from '../glossary.js';
import { Run, moveSound, pulse, scoreRing, sound } from '../feel.js';
import { unfinishedLine } from '../unfinished.js';

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const AT_ONCE = 5; // lines in one go when nothing has to be reviewed
const CONTEXT_PLIES = 6; // how many moves before the position are played out on the board

export function drillView(root, params, navigate) {
  let board = null;
  let destroyed = false;
  let playing = null; // the lines on screen

  // Where a session returns to: the page that started it, or the drill page.
  const leave = () => (params.back ? navigate(params.back, params.backTo || {}) : home());

  async function home() {
    if (playing) { playing.destroy(); playing = null; }
    if (board) { board.destroy(); board = null; }
    clear(root);
    await syncSrsFromChapters();
    const cards = await allSrs();
    const log = await getSetting('reviewLog', {});
    const goal = await getSetting('dailyGoal', 20);
    const today = reviewsToday(log);
    const streak = streakDays(log);
    const trouble = troubleSpots(cards, 1);
    const path = await loadLines();
    const due = pathReviews(path.units, path.state);
    const started = [...path.lines].filter(([id]) => path.state[id]).flatMap(([, list]) => list);
    const best = await bestRace();
    const known = playable(path.lines).length;
    const halfway = await unfinishedLine(path.lines);
    const rung = nextRung(await loadLadder());
    const { reviews: most } = await loadSize();
    const learned = learnedLines(path.lines);
    const weak = learned.filter((l) => !l.solid && !path.state[l.line.unit]?.paused).length;
    if (destroyed) return;

    const left = started.filter((l) => !isLearned(l)).length;
    const inAll = [...path.lines].flatMap(([id, list]) => (path.training.openings.includes(id) ? list : list.filter((l) => l.imported || isLearned(l)))).length;
    const openings = Object.keys(path.state).length;
    root.append(
      h('div', { class: 'card drill-top' },
        h('p', { class: 'streak' }, [streak > 1 ? `${streak}-day streak` : '', `${today} of ${goal} reviews today`].filter(Boolean).join(' · ')),
        h('h2', {}, due.length ? 'Time to review' : weak ? 'Nothing is due, so practise' : 'Nothing is due'),
        h('div', { class: 'progress' }, h('div', { style: { width: `${Math.min(100, (100 * today) / goal)}%` } })),
        h('div', { class: 'btnrow' },
          halfway ? h('button', { class: `btn big ${due.length ? '' : 'accent'}`, onclick: () => openLines([{ line: halfway, kind: 'learn', resume: true }]) }, 'Finish your line') : '',
          h('button', { class: `btn big ${halfway && !due.length ? '' : 'accent'}`, onclick: () => startSession('') }, due.length ? `Review ${count(due.length, 'move')}` : weak ? `Review ${count(weak, 'line')}` : 'Learn a new line'),
          !due.length && weak && learned.length < inAll ? h('button', { class: 'btn big', onclick: () => startSession('', { learn: true }) }, 'Learn a new line') : ''),
        h('p', { class: 'muted small' }, `${learned.length} of ${inAll} lines learned. ${left} to go in the ${openings === 1 ? 'opening' : `${openings} openings`} you have started.${due.length > most ? ` Reviews come about ${most} moves at a time.` : !due.length && weak ? ` ${count(weak, 'line')} not solid yet.` : ''}`)),
      h('div', { class: 'modes' }, h('button', { class: 'mode', disabled: !known, onclick: () => navigate('challenge') },
        h('b', {}, 'Beat the clock'), h('small', {}, known ? 'A minute on the clock. Finished lines add time, mistakes cost it.' : 'Opens once you have learned your first line.'),
        best ? h('span', { class: 'best' }, h('b', {}, String(best)), 'best') : '')),
      h('div', { class: 'card also-card' },
        learned.length || trouble.length ? alsoRow('reviews', 'Practise', 'Your lines and trouble spots', { value: String(learned.length), go: practice }) : '',
        alsoRow('ladder', 'Play the computer', 'The ladder, or a practice game', { value: String(rung), go: () => navigate('ladder', { back: 'drill' }) }),
        alsoRow('puzzles', 'Puzzles', 'Winning moves at your level', { go: () => navigate('puzzles') }),
        alsoRow('vision', 'Visualization', 'See the board without looking', { go: () => navigate('vision') })));
    window.scrollTo(0, 0);
  }

  // What you know already, to work on by choice: all of it, one colour, the positions you miss most, or one opening.
  async function practice() {
    const { lines } = await loadLines();
    const trouble = troubleSpots(await allSrs(), 8);
    if (destroyed) return;
    const all = learnedLines(lines);
    const row = (name, list, which) => {
      const weak = list.filter((l) => !l.solid).length;
      return alsoRow('line', name, `${count(list.length, 'line')} learned, ${weak ? `${weak} not solid yet` : 'all solid'}`, { go: () => practise(which).catch((e) => toast(e.message, 5000)) });
    };
    const of = (side) => all.filter((l) => l.line.side === side);
    const both = of('white').length && of('black').length;
    const openings = [...lines.keys()].map((id) => [id, all.filter((l) => l.line.unit === id)]).filter(([, list]) => list.length);
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: home }, '‹ Drill')),
      h('div', { class: 'section-head' }, h('h2', {}, 'Practise'), h('p', { class: 'section-idea' }, `Up to ${AT_ONCE} lines at a time, the ones you know least first. A line is solid once you got each of its moves right in three reviews in a row.`)),
      h('div', { class: 'card also-card' },
        all.length ? row('All your lines', all, {}) : '',
        both ? row('Your lines as White', of('white'), { side: 'white' }) : '', both ? row('Your lines as Black', of('black'), { side: 'black' }) : '',
        trouble.length ? alsoRow('trouble', 'Trouble spots', 'The positions you miss most', { value: String(trouble.length), go: () => runSession(trouble, 'Trouble spots') }) : ''),
      openings.length > 1 ? h('div', { class: 'card also-card' }, h('h2', {}, 'One opening'), ...openings.map(([id, list]) => row(unitById(id).name, list, { id }))) : '');
    window.scrollTo(0, 0);
  }

  // Plays lines you have learned before they are due: of one opening (`id`) or one colour (`side`), or with `weak` those that are not
  // solid yet in the openings you have not paused. `since`: when you began, so that going on brings the lines you
  // have not played yet. Returns whether there were any.
  async function practise({ id = null, side = null, weak = false, since = Date.now() }) {
    const items = (await toPractise({ id, side, weak, since })).slice(0, AT_ONCE).map(({ line }) => ({ line, kind: 'review', until: line.own.at(-1).at }));
    if (destroyed || !items.length) return false;
    openLines(items, () => morePractice({ id, side, weak, since }));
    return true;
  }
  async function toPractise({ id, side, weak, since }) {
    const { lines, state } = await loadLines();
    return learnedLines(lines).filter((l) => l.last < since && (!id || l.line.unit === id) && (!side || l.line.side === side) && (!weak || (!l.solid && !state[l.line.unit]?.paused)));
  }
  async function morePractice(which) {
    const left = (await toPractise(which)).length;
    return left ? { text: which.weak ? `${count(left, 'more line')} not solid yet.` : `${count(left, 'more line')} to practise.`, name: 'Keep reviewing', go: () => practise(which) } : null;
  }

  function lineText(card) {
    const line = card.line || [];
    if (!line.length) return 'From the starting position';
    const startTurn = (card.startFen || '').split(' ')[1] || 'w';
    let num = Number((card.startFen || '').split(' ')[5] || 1);
    let white = startTurn === 'w';
    return line.map((m, i) => {
      const s = white ? `${num}.${m.san}` : i === 0 ? `${num}…${m.san}` : m.san;
      if (!white) num++;
      white = !white;
      return s;
    }).join(' ');
  }

  // undefined: not a promotion; null: the player cancelled the piece choice.
  async function promotionFor(fen, from, to) {
    if (!isPromotion(fen, from, to)) return undefined;
    return pickPromotion(fen.split(' ')[1] === 'w' ? 'white' : 'black');
  }

  function askOn(fen, lastUci, color, onMove, more = {}) {
    if (destroyed || !board) return;
    board.show({ fen, orientation: color, lastMove: lastUci ? [lastUci.slice(0, 2), lastUci.slice(2, 4)] : undefined, ...more }, { side: color, onMove });
  }

  function boardShell(title) {
    clear(root);
    const host = h('div', { class: 'cg-board-host' });
    const info = h('div', { class: 'drill-info play-text' });
    const controls = h('div', { class: 'btnrow play-controls' });
    root.append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: () => { engine.stop('drill'); board?.destroy(); board = null; leave(); } }, params.back ? '‹ Back' : '‹ Drill'), h('div', { class: 'spacer' }), h('span', { class: 'muted play-title' }, title)),
      h('div', { class: 'study-grid play-screen' }, h('div', { class: 'board-col' }, h('div', { class: 'cg-wrap-outer' }, host)), h('div', { class: 'side-col' }, info, controls)),
    );
    board?.destroy();
    board = playBoard(host, { drawable: { enabled: true } });
    return { info, controls };
  }

  // ---- Whole lines -------------------------------------------------------------------------

  // more: what the session leaves over, as playLines wants it.
  function openLines(items, more) {
    playing?.destroy();
    if (board) { board.destroy(); board = null; }
    playing = playLines(root, items, {
      back: params.back ? '‹ Back' : '‹ Drill', leave, navigate, more,
      onward: async () => { const step = params.onward ? await nextStep() : null; return step && { name: step.name, go: () => navigate('today', { go: step.id }) }; },
      nextAfter: async (line) => {
        const { lines, state, training } = await loadLines();
        // In today's session the plan says what comes next; elsewhere you stay with the opening you chose.
        const next = params.today ? planLine(lines, state, training.stages) : nextLine(lines, state, { after: line.unit }) || planLine(lines, state, training.stages);
        if (!next) return null;
        const { done, total } = lineProgress(lines.get(next.unit));
        return { line: next, place: next.unit === line.unit ? `${done + 1} of ${total}` : unitById(next.unit).name };
      },
    });
  }

  // What is left once a session is over: what is still due (`due` finds it, `go` plays it), then, with `weak`, the
  // lines that are not solid yet and were not played in it.
  const stillDue = (due, go, weak = false) => {
    const since = Date.now();
    return async () => {
      const list = await due();
      if (!list.length) return weak ? morePractice({ weak, since }) : null;
      const { lines } = await loadLines();
      return { text: `${count(list.length, 'move')} still due, in ${count(reviewLines(list, lines).length, 'more line')}.`, name: 'Keep reviewing', go: () => go().catch((e) => toast(e.message, 5000)) };
    };
  };
  const allDue = async (side = null) => { const { units, state } = await loadLines(); return pathReviews(units, state, { side }); };
  const dueCards = (cards) => cards.filter((c) => c.seen && c.due <= Date.now()).sort((a, b) => a.due - b.due);

  // Lines due among some positions, or else the first line that teaches one of them.
  async function startSession(filter, { learn = false } = {}) {
    const { state, lines, training } = await loadLines();
    if (destroyed) return;
    const all = [...lines.values()].flat();
    let line; let findDue; let label = 'the openings you have started';
    if (!filter || filter.startsWith('color:')) {
      const side = filter.slice(6) || null;
      findDue = () => allDue(side);
      const mine = new Map([...lines].filter(([id]) => !side || unitById(id).side === side));
      line = planLine(mine, state, training.stages) || nextLine(mine, state); // the same line as on Today; then openings outside the plan
    } else {
      const chapters = filter.startsWith('section:') ? sectionChapterIds(await loadSectionIndex(), filter.slice(8)) : [filter];
      if (filter.startsWith('section:')) label = section(filter.slice(8))?.name || 'this opening';
      else label = 'this chapter';
      const cards = async () => (await allSrs()).filter((c) => (c.chapterIds || [c.chapterId]).some((id) => chapters.includes(id)));
      findDue = async () => dueCards(await cards());
      const keys = new Set((await cards()).filter((c) => !c.seen).map((c) => c.key));
      line = all.find((l) => l.own.some((o) => o.card && keys.has(o.card.key)));
    }
    const due = learn ? [] : await findDue();
    const reviews = reviewLines(due, lines, (await loadSize()).reviews).map((r) => ({ ...r, kind: 'review' }));
    if (destroyed) return;
    if (reviews.length) openLines(reviews, stillDue(findDue, () => startSession(filter), !filter));
    else if (!filter && !learn && await practise({ weak: true })) return;
    else if (line) openLines([{ line, kind: 'learn' }]);
    else toast(`Nothing is due in ${label}, and you have learned every line.`, 5000);
  }

  async function startToday() {
    const { reviews, line, held, due } = await loadToday();
    // Reviews chosen again once nothing is due: the lines you do not know well yet.
    if (params.reviews && !due && await practise({ weak: true })) return;
    if (held) await logPlan('held');
    if (destroyed) return;
    const items = [...reviews.map((r) => ({ ...r, kind: 'review' })), ...(line ? [{ line, kind: 'learn' }] : [])];
    if (items.length) openLines(items, stillDue(allDue, startToday, true)); else leave();
  }

  // One opening: what is due in it, then its next line, unless more is due than one session holds.
  async function startUnit(id) {
    const { units, lines } = await loadLines();
    if (destroyed) return;
    const due = dueCards(units.get(id).cards);
    const { reviews: most } = await loadSize();
    if (destroyed) return;
    const line = due.length > most ? null : lines.get(id).find((l) => !isLearned(l));
    const items = [...reviewLines(due, lines, most).map((r) => ({ ...r, kind: 'review' })), ...(line ? [{ line, kind: 'learn' }] : [])];
    if (items.length) openLines(items, stillDue(async () => dueCards((await loadLines()).units.get(id).cards), () => startUnit(id))); else { toast('Nothing is due, and you have learned every line of this opening.', 5000); leave(); }
  }

  async function startLine(id) {
    const { lines } = await loadLines();
    if (destroyed) return;
    const line = [...lines.values()].flat().find((l) => l.id === id);
    if (line) openLines([{ line, kind: 'learn', resume: params.resume }]); else leave();
  }

  // Why the moves of a card are played: the guides' explanation of the position after `uci`,
  // else the one in the lines, else the chapter's own note, else nothing.
  function reasonFor(card, uci, notes, inLines) {
    const ch = new Chess(card.fen);
    ch.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const note = notes[card.color].get(fenKey(ch.fen()));
    return note?.text || noteFor(inLines, card.color, card.fen, uci) || (uci === card.uci ? card.comment : '') || '';
  }

  async function runSession(cards, title) {
    const [notes, inLines] = await Promise.all([
      loadGuides().catch(() => []).then((guides) => Object.fromEntries(['white', 'black'].map((side) => [side, guideNotes(guides, { side })]))),
      loadMoveNotes(),
    ]);
    if (destroyed) return;
    const session = new DrillSession(cards);
    const streak = new Run();
    const { info, controls } = boardShell(title);
    const host = root.querySelector('.cg-board-host');

    const finish = async () => {
      const log = await getSetting('reviewLog', {});
      if (destroyed) return;
      const { right, passed, chained } = session;
      sound(right === passed ? 'perfect' : 'done');
      clear(info).append(h('div', { class: 'finish' }, scoreRing(right, passed), h('div', {}, h('h2', {}, 'Session done'), h('p', { class: 'muted' }, `${right} of ${passed} first try${chained ? `; ${chained} played on along their line` : ''}`))),
        h('p', { class: 'muted' }, `${reviewsToday(log)} reviews today · ${streakDays(log)}-day streak`), rewardNote());
      clear(controls).append(h('button', { class: 'btn accent', onclick: leave }, 'Back'));
    };

    // Positions along the card's line, from its start up to the card's position.
    const lineFens = (card) => {
      const ch = new Chess(card.startFen || card.fen);
      const fens = [ch.fen()];
      for (const m of card.line || []) {
        try { ch.move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), promotion: m.uci[4] }); } catch (e) { return [card.fen]; }
        fens.push(ch.fen());
      }
      return fens;
    };

    const present = (step) => {
      if (destroyed) return;
      engine.stop('drill');
      if (!step) { finish(); return; }
      const { card, continued } = step;
      const color = card.color;
      const moves = cardMoves(card);
      const side = color === 'white' ? 'White' : 'Black';
      let missed = false;
      let answered = false;
      const status = step.again ? 'Once more' : 'Your turn';
      const line = card.line || [];
      const heading = h('h3', {}, `${side} to move: find your repertoire move`);
      const chapter = h('span'); // the chapter, once you have answered: its name can give the move away
      clear(info).append(
        h('div', { class: 'muted play-status' }, h('b', { class: 'drill-mode' }, status), ` · ${session.passed} / ${session.total} done`, chapter),
        h('div', { class: 'drill-line' }, lineText(card)), heading);
      info.scrollTop = 0;
      clear(controls);
      const feedback = h('div', { class: 'drill-feedback', 'aria-live': 'polite' });
      const why = h('div', { class: 'drill-why', 'aria-live': 'polite' });
      const arrows = () => moves.map((m) => ({ orig: m.uci.slice(0, 2), dest: m.uci.slice(2, 4), brush: 'green' }));
      const reasonBox = (uci) => { const after = new Chess(card.fen); const mv = after.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); const r = withoutPlans(reasonFor(card, uci, notes, inLines), { fen: mv.after, side: color, played: [...line.map((m) => m.san), mv.san] }); return r ? h('div', { class: 'comment' }, ...richText(r)) : ''; };

      const ask = () => {
        if (destroyed) return;
        info.append(feedback, why);
        controls.append(h('button', { class: 'btn', onclick: () => reveal() }, 'Show answer'));
        askOn(card.fen, card.prevUci, color, onMove, { drawable: { autoShapes: [] } });
      };

      let revealed = false;
      const reveal = () => {
        // Show the answer once; the move can then be played on the board as usual.
        if (revealed) return;
        revealed = true;
        missed = true;
        askOn(card.fen, card.prevUci, color, onMove); // a wrong move may still be on the board
        engine.stop('drill');
        clear(why);
        heading.remove();
        board.set({ drawable: { autoShapes: arrows() } });
        clear(feedback).append(h('div', { class: 'answer' }, `Answer: ${moves.map((m) => m.san).join(' / ')} (play it on the board)`), reasonBox(moves[0].uci));
        const b = controls.querySelector('button');
        if (b) { b.disabled = true; b.textContent = 'Answer shown'; }
      };

      const wrong = async (mv) => {
        streak.miss();
        sound('wrong');
        pulse(host, mv.to, color, false);
        board.pause(() => { if (!answered) askOn(card.fen, card.prevUci, color, onMove); }, 500);
        const first = !missed;
        missed = true;
        Object.assign(card, noteMistake(card, mv.san));
        const line = h('div', { class: 'bad' }, `✗ ${mv.san} isn't your move here. Try again.`);
        if (!revealed) clear(feedback).append(line);
        engine.stop('drill');
        const reason = h('div', { class: 'muted' }, `Checking ${mv.san}…`);
        clear(why).append(reason);
        if (first) await putSrs(card);
        const text = await whyWrong(card.fen, mv);
        if (!reason.isConnected) return; // another move or question since
        if (text) { reason.textContent = text; reason.className = ''; } else reason.remove();
      };

      const go = (uci) => present(session.next(step, uci));

      const onMove = async (from, to) => {
        const promotion = await promotionFor(card.fen, from, to);
        if (promotion === null) { askOn(card.fen, card.prevUci, color, onMove); return; }
        const mv = new Chess(card.fen).move({ from, to, promotion });
        const uci = mv.from + mv.to + (mv.promotion || '');
        if (!moves.some((m) => m.uci === uci)) { wrong(mv); return; }
        answered = true;
        chapter.textContent = ` · ${card.chapterName}`;
        moveSound(mv.san);
        pulse(host, mv.to, color, true);
        if (!missed) sound('right', streak.right());
        const others = moves.filter((m) => m.uci !== uci).map((m) => m.san);
        // The next question may carry on from here, so the reason keeps quiet about its answer.
        const reason = withoutPlans(reasonFor(card, uci, notes, inLines), { fen: mv.after, side: color, played: [...line.map((m) => m.san), mv.san] });
        board.clearPause();
        board.lock({ shapes: [] });
        clear(controls);
        heading.remove(); // the result takes its place
        info.scrollTop = 0;
        clear(feedback).append(h('div', { class: 'ok' }, `✓ ${mv.san}${others.length ? ` (also in your repertoire: ${others.join(', ')})` : ''}`, missed ? '' : streak.badge()), reason ? h('div', { class: 'comment' }, ...richText(reason)) : '');
        // A miss is saved at once, so leaving now doesn't lose it, and comes back this session.
        const done = async (g) => {
          for (const b of controls.querySelectorAll('button')) b.disabled = true;
          const saved = await grade(card, g);
          session.tested(step, g !== 'again', saved);
          if (g !== 'again') await setSetting('reviewLog', logReview(await getSetting('reviewLog', {})));
          go(uci);
        };
        if (missed) {
          controls.append(h('button', { class: 'btn accent', onclick: () => done('again') }, 'Next'), h('span', { class: 'muted small' }, 'This one comes back before the session ends.'));
        } else if (step.again) {
          controls.append(h('button', { class: 'btn accent', onclick: () => done('good') }, 'Next'));
        } else {
          controls.append(...[['hard', 'Hard'], ['good', 'Good'], ['easy', 'Easy']].map(([g, label]) => h('button', { class: `btn ${g === 'good' ? 'accent' : ''}`, onclick: () => done(g) }, label)));
        }
      };

      // Play out the line to the position: the last few moves from scratch, or only the
      // opponent's reply when carrying on from the previous position.
      const fens = lineFens(card);
      const from = Math.max(0, fens.length - (continued ? 2 : 1 + CONTEXT_PLIES));
      board.cancelMove(); // another position
      board.show({ orientation: color, fen: fens[from], lastMove: undefined, drawable: { autoShapes: [] } }, { side: color, wait: true });
      const play = (i) => {
        if (i >= fens.length - 1) { ask(); return; }
        const m = line[i];
        moveSound(m.san);
        board.show({ fen: fens[i + 1], lastMove: [m.uci.slice(0, 2), m.uci.slice(2, 4)] }, { side: color, wait: true });
        board.pause(() => play(i + 1), 420);
      };
      board.pause(() => play(from), continued ? 250 : 350);
    };

    present(session.next());
  }

  const orHome = (started) => started.catch((e) => toast(e.message, 5000)).then(() => { if (!playing && !destroyed) home(); });
  if (params.today) orHome(startToday());
  else if (params.line) orHome(startLine(params.line));
  else if (params.unit) orHome(startUnit(params.unit));
  else if (params.section) orHome(syncSrsFromChapters().then(() => startSession(`section:${params.section}`)));
  else home();

  return { busy: () => !!board || !!playing, destroy() { destroyed = true; engine.stop('drill'); playing?.destroy(); board?.destroy(); } };
}
