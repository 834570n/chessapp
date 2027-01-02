// Drill tab: review what is due and learn new lines, for any opening. Both are played as whole
// lines (line.js). Trouble spots are drilled one position at a time, and "Play through a chapter"
// goes through every line of one chapter.
import { rewardNote } from './rewardNote.js';
import { withoutPlans } from '../spoilers.js';
import { Chess } from 'chess.js';
import { playBoard } from '../playBoard.js';
import { h, clear, toast } from '../ui.js';
import { grade, syncSrsFromChapters, cardMoves, troubleSpots, noteMistake, logReview, reviewsToday, streakDays } from '../srs.js';
import { getChapter, allChapters, allSrs, putSrs, getSetting, setSetting } from '../db.js';
import { parseGame, fenKey } from '../pgn.js';
import { DrillSession } from '../session.js';
import { guideNotes } from '../guideDrills.js';
import { loadGuides } from '../guides.js';
import { engine } from '../engine.js';
import { whyWrong } from '../why.js';
import { isPromotion, pickPromotion } from '../promotion.js';
import { GROUPS, SECTIONS, section, children } from '../openingMap.js';
import { loadSectionIndex, sectionChapterIds } from '../sectionIndex.js';
import { pathReviews, unit as unitById } from '../path.js';
import { isLearned, learnedLines, lineProgress, loadLines, loadMoveNotes, loadToday, nextLine, noteFor, reviewLines } from '../course.js';
import { loadSize, logPlan, planLine } from '../plan.js';
import { loadTraining } from '../training.js';
import { MODES, loadBests, playable } from '../challenge.js';
import { nextStep } from '../nextStep.js';
import { loadLadder, nextRung } from '../ladder.js';
import { alsoRow } from './alsoRow.js';
import { playLines } from './line.js';
import { richText } from '../glossary.js';
import { Run, moveSound, pulse, scoreRing, sound } from '../feel.js';
import { unfinishedLine } from '../unfinished.js';

// Sections in map order with their depth (top-level sections first, then their sub-sections).
function mapRows() {
  const out = [];
  const add = (s, depth) => { out.push({ s, depth }); for (const c of children(s.id)) add(c, depth + 1); };
  for (const g of GROUPS) for (const s of SECTIONS.filter((x) => x.group === g.id && !x.parent)) add(s, 0);
  return out;
}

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
    const trouble = troubleSpots(cards, 8);
    const path = await loadLines();
    const due = pathReviews(path.units, path.state);
    const started = [...path.lines].filter(([id]) => path.state[id]).flatMap(([, list]) => list);
    const bests = await loadBests();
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
      h('div', { class: 'card' }, h('h2', {}, 'Challenges'),
        known ? '' : h('p', { class: 'muted small' }, 'They open once you have learned your first line.'),
        h('div', { class: 'modes' }, ...Object.values(MODES).map((m) => h('button', { class: 'mode', disabled: !known, onclick: () => navigate('challenge', { mode: m.id }) },
          h('b', {}, m.name), h('small', {}, m.about), bests[m.id] ? h('span', { class: 'best' }, h('b', {}, String(bests[m.id])), 'best') : '')))),
      h('div', { class: 'card also-card' },
        learned.length ? alsoRow('reviews', 'Practise your lines', 'Any line you have learned, due or not', { value: String(learned.length), go: yourLines }) : '',
        trouble.length ? alsoRow('trouble', 'Trouble spots', 'The positions you miss most', { value: String(trouble.length), go: () => runSession(trouble, 'Trouble spots') }) : '',
        alsoRow('ladder', 'The ladder', 'Beat the computer and it goes up 100', { value: String(rung), go: () => navigate('ladder', { back: 'drill' }) }),
        alsoRow('award', 'Opening exams', 'Prove a whole opening from memory', { go: () => navigate('progress', { back: 'drill', tab: 'openings' }) }),
        alsoRow('puzzles', 'Puzzles', 'Winning moves at your level', { go: () => navigate('puzzles') }),
        alsoRow('vision', 'Visualization', 'See the board without looking', { go: () => navigate('vision') }),
        alsoRow('games', 'Practice game', 'Your opening against the app', { go: () => navigate('play', { back: 'drill' }) }),
        alsoRow('line', 'One opening', 'Choose what to work on', { go: choose })));
    window.scrollTo(0, 0);
  }

  // The lines you have learned, whether or not they are due: all of them, or those of one opening.
  async function yourLines() {
    const { lines } = await loadLines();
    if (destroyed) return;
    const all = learnedLines(lines);
    const row = (name, list, id) => {
      const weak = list.filter((l) => !l.solid).length;
      return alsoRow('line', name, `${count(list.length, 'line')} learned, ${weak ? `${weak} not solid yet` : 'all solid'}`, { go: () => practise({ id }).catch((e) => toast(e.message, 5000)) });
    };
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: home }, '‹ Drill')),
      h('div', { class: 'section-head' }, h('h2', {}, 'Practise your lines'), h('p', { class: 'section-idea' }, `Up to ${AT_ONCE} lines at a time, the ones you know least first. A line is solid once you got each of its moves right in three reviews in a row.`)),
      h('div', { class: 'card also-card' }, row('All your lines', all, null),
        ...[...lines.keys()].map((id) => [id, all.filter((l) => l.line.unit === id)]).filter(([, list]) => list.length).map(([id, list]) => row(unitById(id).name, list, id))));
    window.scrollTo(0, 0);
  }

  // Plays lines you have learned before they are due: of one opening (`id`), or with `weak` those that are not
  // solid yet in the openings you have not paused. `since`: when you began, so that going on brings the lines you
  // have not played yet. Returns whether there were any.
  async function practise({ id = null, weak = false, since = Date.now() }) {
    const items = (await toPractise({ id, weak, since })).slice(0, AT_ONCE).map(({ line }) => ({ line, kind: 'review', until: line.own.at(-1).at }));
    if (destroyed || !items.length) return false;
    openLines(items, () => morePractice({ id, weak, since }));
    return true;
  }
  async function toPractise({ id, weak, since }) {
    const { lines, state } = await loadLines();
    return learnedLines(lines).filter((l) => l.last < since && (!id || l.line.unit === id) && (!weak || (!l.solid && !state[l.line.unit]?.paused)));
  }
  async function morePractice(which) {
    const left = (await toPractise(which)).length;
    return left ? { text: which.weak ? `${count(left, 'more line')} not solid yet.` : `${count(left, 'more line')} to practise.`, name: 'Keep reviewing', go: () => practise(which) } : null;
  }

  // Work on one opening, one colour or one chapter instead of what the plan offers.
  async function choose() {
    const [idx, training] = [await loadSectionIndex(), await loadTraining()];
    const sectionRows = mapRows().filter(({ s }) => idx.total(s.id).cards > 0); // in map order
    if (destroyed) return;
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: home }, '‹ Drill')),
      h('div', { class: 'section-head' }, h('h2', {}, 'One opening'), h('p', { class: 'section-idea' }, 'Tap one to review it, or to learn its next line when nothing is due.'),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn', onclick: () => startSession('color:white') }, 'All White openings'), h('button', { class: 'btn', onclick: () => startSession('color:black') }, 'All Black openings'))),
      h('div', { class: 'card' }, ...sectionRows.map(({ s, depth }) => {
        const t = idx.total(s.id);
        return h('button', { class: `chapter-progress d${Math.min(depth, 2)}`, onclick: () => startSession(`section:${s.id}`) },
          h('div', { class: 'cp-head' }, h('span', {}, s.focus && depth === 0 && !training.chosen ? '★ ' : '', s.name),
            h('span', { class: 'muted small' }, `${t.learned}/${t.cards}`, t.due ? h('span', { class: 'badge warn' }, `${t.due} due`) : '')),
          h('div', { class: 'progress' }, h('div', { style: { width: `${(100 * t.learned) / t.cards}%` } })));
      })),
      h('div', { class: 'card' },
        h('h2', {}, 'Play through a chapter'),
        h('p', { class: 'muted' }, 'Every line of one chapter in order, finding your side’s moves. Best for the Plans chapters.'),
        lessonPick()));
    window.scrollTo(0, 0);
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

  function lessonPick() {
    const sel = h('select', { class: 'select' });
    allChapters().then((list) => list.filter((c) => c.kind !== 'game' && c.set !== 'library').forEach((c) => sel.append(h('option', { value: c.id }, `${c.set === 'plans' ? 'Plan' : c.orientation === 'white' ? 'White' : 'Black'} · ${c.name}`))));
    return h('div', {}, sel, h('div', { class: 'btnrow' }, h('button', { class: 'btn', onclick: () => lesson(sel.value) }, 'Play through')));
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

  // Lesson: walk every root-to-leaf line of a chapter; user plays their side.
  async function lesson(chapterId) {
    const [ch, inLines] = await Promise.all([getChapter(chapterId), loadMoveNotes()]);
    if (!ch || destroyed) return;
    const { root: tree } = parseGame(ch.pgn);
    const mySide = ch.orientation === 'black' ? 'black' : 'white';
    const myColor = mySide[0];
    const lines = [];
    const walk = (n, path) => { if (!n.children.length) { lines.push(path); return; } for (const c of n.children) walk(c, [...path, c]); };
    walk(tree, []);
    const { info, controls } = boardShell('Play through');
    let li = 0, mistakes = 0;
    let said = null; // the note on the opponent's move, shown with your answer because it can name it
    const playLine = () => {
      if (destroyed) return;
      if (li >= lines.length) { clear(info).append(h('h2', {}, 'Lesson complete'), h('p', {}, `${lines.length} line(s), ${mistakes} mistake(s).`)); clear(controls).append(h('button', { class: 'btn accent', onclick: home }, 'Back')); return; }
      const line = lines[li];
      let k = 0;
      said = null;
      // Your move without a note of its own gets the explanation from the lines.
      const noteOn = (i) => withoutPlans(line[i].comment || noteFor(inLines, mySide, (line[i - 1] || tree).fen, line[i].uci), { fen: line[i].fen, side: mySide, played: line.slice(0, i + 1).map((n) => n.san) });
      // find where the user's job starts (first point where this line differs from previous)
      const step = () => {
        if (destroyed) return;
        if (k >= line.length) { info.append(h('div', { class: 'ok' }, 'Line complete')); li++; board.lock(); board.pause(playLine, 900); return; }
        const node = line[k];
        const parentFen = k === 0 ? tree.fen : line[k - 1].fen;
        const stm = parentFen.split(' ')[1];
        const prev = k === 0 ? null : line[k - 1];
        if (stm !== myColor) {
          // opponent move: auto-play
          board.show({ fen: node.fen, lastMove: [node.uci.slice(0, 2), node.uci.slice(2, 4)] }, { side: ch.orientation, wait: k + 1 < line.length });
          said = noteOn(k) ? h('div', { class: 'comment' }, noteOn(k)) : null;
          k++;
          if (k >= line.length && said) info.append(said);
          board.pause(step, 450);
          return;
        }
        const color = stm === 'w' ? 'white' : 'black';
        const ask = () => askOn(parentFen, prev && prev.uci, color, onMove, { drawable: { autoShapes: [] } });
        const onMove = async (from, to) => {
          const promotion = await promotionFor(parentFen, from, to);
          if (destroyed || !board) return;
          if (promotion === null) { ask(); return; }
          const mv = new Chess(parentFen).move({ from, to, promotion });
          if (mv.from + mv.to + (mv.promotion || '') === node.uci) {
            clear(info).append(h('div', { class: 'muted' }, `Line ${li + 1} / ${lines.length}`), said || '', h('div', { class: 'ok' }, `✓ ${node.san}`), noteOn(k) ? h('div', { class: 'comment' }, noteOn(k)) : '');
            said = null;
            clear(controls);
            board.show({ fen: node.fen, lastMove: [from, to], drawable: { autoShapes: [] } }, { side: color, wait: k + 1 < line.length });
            k++;
            board.pause(step, 350);
          } else {
            // A move of another line in this chapter is no mistake.
            const other = (k === 0 ? tree : prev).children.some((n) => n.uci === mv.from + mv.to + (mv.promotion || ''));
            if (!other) mistakes++;
            info.append(other ? h('div', {}, `${mv.san} is in this chapter too, but this line goes another way. What else do you play here?`) : h('div', { class: 'bad' }, `✗ ${mv.san}. Try again.`));
            info.scrollTop = info.scrollHeight;
            clear(controls).append(h('button', { class: 'btn', onclick: () => { board.clearPause(); ask(); board.set({ drawable: { autoShapes: [{ orig: node.uci.slice(0, 2), dest: node.uci.slice(2, 4), brush: 'green' }] } }); } }, 'Hint'));
            board.pause(ask, 500);
          }
        };
        ask();
      };
      // fast-forward the shared prefix with the previous line
      if (li > 0) {
        const prevLine = lines[li - 1];
        while (k < line.length && k < prevLine.length - 1 && prevLine[k] === line[k]) k++;
        const at = k === 0 ? tree : line[k - 1];
        board.show({ fen: at.fen, orientation: ch.orientation, lastMove: undefined }, { side: ch.orientation, wait: true });
      } else board.show({ fen: tree.fen, orientation: ch.orientation, lastMove: undefined }, { side: ch.orientation, wait: true });
      clear(controls);
      step();
    };
    playLine();
  }

  const orHome = (started) => started.catch((e) => toast(e.message, 5000)).then(() => { if (!playing && !destroyed) home(); });
  if (params.today) orHome(startToday());
  else if (params.learn) orHome(startSession('', { learn: true }));
  else if (params.line) orHome(startLine(params.line));
  else if (params.unit) orHome(startUnit(params.unit));
  else if (params.section) orHome(syncSrsFromChapters().then(() => startSession(`section:${params.section}`)));
  else if (params.lessonChapter) lesson(params.lessonChapter);
  else home();

  return { busy: () => !!board || !!playing, destroy() { destroyed = true; engine.stop('drill'); playing?.destroy(); board?.destroy(); } };
}
