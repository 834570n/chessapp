// Plays whole lines of an opening on the board. A new line is taught from its first move to its
// last (each move with its reason), then played back from memory; a line due for review is only
// played from memory. Every answer from memory goes to the position's drill card.
import { rewardNote } from './rewardNote.js';
import { Chess } from 'chess.js';
import { playBoard } from '../playBoard.js';
import { h, clear, toast } from '../ui.js';
import { ICONS } from '../icons.js';
import { getSetting, getSrs, putSrs, setSetting } from '../db.js';
import { cardMoves, grade, logReview, noteMistake, streakDays } from '../srs.js';
import { engine } from '../engine.js';
import { verdict } from '../book.js';
import { notationHelp, richText } from '../glossary.js';
import { isPromotion, pickPromotion } from '../promotion.js';
import { whyWrong } from '../why.js';
import { lineSteps, loadCourse, newMoves, prepareLine, sayMove, withMarks } from '../course.js';
import { LineRun, learnStages, reviewStages } from '../lineRun.js';
import { mainline, treeFromMoves } from '../pgn.js';
import { updatePath } from '../path.js';
import { activeDays, logPlan } from '../plan.js';
import { Run, celebrate, moveSound, pulse, scoreRing, sound, weekStrip } from '../feel.js';
import { withoutPlans } from '../spoilers.js';
import { clearLine, placeIn, saveLine } from '../unfinished.js';
import { noteFeed } from '../noteFeed.js';
import '../line.css';

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const PAUSE = { known: 280, reply: 550, right: 750 };
const surname = (name) => name.split(',')[0].trim();
const sideName = (white) => (white ? 'White' : 'Black');

// items: [{line, kind: 'learn' | 'review', until, resume}], played one after the other. `resume` goes straight on
// from where a new line was left (unfinished.js). nextAfter(line)
// gives the line to offer once a new one is learned: {line, place} or null; `onward` what comes after
// all of them: {name, go} or null; `more` what a session of reviews left over: {text, name, go} or null.
export function playLines(root, items, { back = '‹ Back', leave, nextAfter = async () => null, onward = async () => null, more = async () => null, navigate }) {
  let destroyed = false;
  let engineBusy = false;

  const host = h('div', { class: 'cg-board-host' });
  const bar = h('div', { class: 'progress line-progress', role: 'progressbar', 'aria-label': 'This line', 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('div'));
  const evalBar = h('div', { class: 'line-eval' }, h('i'), h('span'));
  const title = h('span', { class: 'muted play-title' });
  const text = h('div', { class: 'line-text play-text' });
  const ask = h('div', { class: 'line-ask', 'aria-live': 'polite' });
  const askRow = h('div', { class: 'line-askrow' }, ask);
  const controls = h('div', { class: 'btnrow play-controls' });
  const screen = h('div', { class: 'study-grid play-screen line-screen' },
    h('div', { class: 'board-col' }, bar, evalBar, h('div', { class: 'cg-wrap-outer' }, host)),
    h('div', { class: 'side-col' }, text, askRow, controls));
  clear(root).append(h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: () => leave() }, back), h('div', { class: 'spacer' }), title), screen);
  const board = playBoard(host);
  const onKey = (e) => {
    if (e.key === 'ArrowLeft') controls.querySelector('[data-step="-1"]')?.click();
    else if (e.key === 'ArrowRight') controls.querySelector('[data-step="1"]')?.click();
  };
  window.addEventListener('keydown', onKey);
  window.scrollTo(0, 0);

  const answered = new Set(); // positions already found from memory in this session
  const streak = new Run(); // right answers in a row, from line to line
  let n = -1;
  let tally = { right: 0, asked: 0 };

  // ---- The board ---------------------------------------------------------------------------

  const place = (steps, side, ply, { shapes = [], badge = '', onMove = null, wait = false } = {}) => {
    const s = steps[ply];
    const turn = s.fen.split(' ')[1] === 'w' ? 'white' : 'black';
    const marks = s.mark || badge ? [{ orig: s.to, label: { text: s.mark ? '?' : badge, fill: s.mark ? '#e68f00' : '#15781B' } }] : [];
    board.show({
      fen: s.fen, orientation: side, turnColor: turn, lastMove: s.uci ? [s.from, s.to] : undefined, check: /[+#]/.test(s.san || '') ? turn : false,
      drawable: { autoShapes: [...shapes, ...marks] },
    }, { side, onMove, wait });
    showEval(s.cp ?? (ply === 0 ? 20 : null));
  };
  const showEval = (cp) => {
    evalBar.style.visibility = cp === null ? 'hidden' : '';
    if (cp === null) return;
    const v = verdict(cp);
    evalBar.firstChild.style.width = `${100 / (1 + Math.exp(-cp / 220))}%`;
    evalBar.lastChild.textContent = v.score.replace('-', '−');
    evalBar.setAttribute('aria-label', v.text);
    evalBar.title = v.text;
  };
  const showProgress = (p) => { bar.firstChild.style.width = `${Math.round(100 * p)}%`; bar.setAttribute('aria-valuenow', Math.round(100 * p)); };
  const notes = noteFeed(text, askRow);
  const { say } = notes;
  // The reason of a move of yours. Its name shows once the next move has been played.
  const mine = (step, body) => h('p', { class: 'mine' }, h('b', {}, `${step.number}${step.san}${body ? ' ' : ''}`), ...richText(body));
  const line2 = (label, body, cls = '') => h('p', { class: cls }, label ? h('b', {}, `${label} `) : '', ...richText(body));

  // ---- One line ----------------------------------------------------------------------------

  function start(index) {
    n = index;
    board.clearPause();
    const item = items[n];
    if (!item) { finishAll(); return; }
    const { line } = item;
    showProgress(0);
    if (item.kind === 'learn') { intro(item); return; }
    const own = line.own.map((o) => ({ ply: o.at + 1, seen: !!o.card?.seen }));
    const skip = new Set(line.own.filter((o) => !o.card?.seen || answered.has(o.card.key)).map((o) => o.at + 1));
    const last = item.until + 1;
    skip.delete(last);
    // Moves you have just played run by first. The last line's button must be gone by then: a second tap on it
    // would skip this line.
    say(''); clear(ask);
    clear(controls).append(h('button', { class: 'btn', disabled: true }, 'Hint'));
    play(item, line, reviewStages(own, { until: last, skip }));
  }

  // Where the line leads, before it starts.
  async function intro(item) {
    const { line } = item;
    clear(controls);
    title.textContent = line.name;
    const steps = withMarks(lineSteps(line), line.side);
    const fresh = newMoves(line);
    const known = line.own.findIndex((o) => !o.card?.seen);
    item.fresh = fresh > 0;
    const ready = prepareLine(line); // the drill cards of its moves, while you read
    ready.catch(() => {});
    place(steps, line.side, fresh ? steps.length - 1 : 0); // a line you know is asked for next, so it isn't shown
    const left = await placeIn(line);
    if (destroyed) return;
    say(h('div', { class: 'line-kicker' }, fresh ? 'New line' : 'You know this line', ` · you play ${sideName(line.side === 'white')}`), h('h2', {}, line.name), fresh ? line2('', line.summary) : '',
      h('p', { class: 'muted' }, left ? 'You were in the middle of this line.' : !fresh ? 'Play it from memory, or go through it again with the explanations.'
        : `${count(line.own.length, 'move')} of yours${known > 0 ? `; you know the first ${known === 1 ? 'one' : known}` : ''}. This is where it leads.`),
      fresh ? h('p', {}, notationHelp()) : '');
    clear(ask);
    const go = async (again, from = null) => {
      for (const b of controls.querySelectorAll('button')) b.disabled = true;
      let full;
      try { full = await ready; } catch (e) { toast(`This line could not be prepared: ${e.message}`, 6000); leave(); return; }
      if (destroyed) return;
      if (from) { play(item, full, null, from); return; }
      play(item, full, learnStages(full.own.map((o) => ({ ply: o.at + 1, seen: again ? false : !!o.card?.seen }))));
    };
    if (left) {
      item.fresh = left.fresh;
      if (item.resume) { item.resume = false; go(false, left); return; }
      clear(controls).append(h('button', { class: 'btn accent', onclick: () => go(false, left) }, 'Go on'), h('button', { class: 'btn', onclick: () => go(true) }, 'Start again'));
      return;
    }
    clear(controls).append(fresh ? h('button', { class: 'btn accent', onclick: () => go(false) }, 'Start')
      : h('button', { class: 'btn accent', onclick: () => go(false) }, 'From memory'), fresh ? '' : h('button', { class: 'btn', onclick: () => go(true) }, 'Teach me again'));
  }

  // `from`: the place where this line was left, instead of its stages.
  function play(item, line, stages, from = null) {
    const steps = withMarks(lineSteps(line), line.side);
    const { side } = line;
    const run = from ? LineRun.from(from.run) : new LineRun(stages);
    const cards = new Map(line.own.map((o) => [o.at + 1, o.card?.key]));
    const white = side === 'white';
    let at = from ? from.at : 0; // the position reached
    let open = 0; // the ply of the question on the board, 0 while there is none
    // While you play from memory nothing may name the line: most names have its moves in them.
    const reviews = items.filter((i) => i.kind === 'review');
    const which = reviews.length > 1 ? ` ${reviews.indexOf(item) + 1} of ${reviews.length}` : '';
    const untold = item.kind === 'review' ? `Review${which}` : 'From memory';
    title.textContent = untold;
    // Nor may the reason of one move give away the next ones, here or in a line that goes another way.
    // An earlier reason that is still on the screen must not name what is asked `now` either.
    const filtered = (body, ply) => withoutPlans(body, { fen: steps[ply].fen, side, played: steps.slice(1, ply + 1).map((s) => s.san) });
    const reason = (ply, now = ply) => (now === ply ? filtered(steps[ply].text, ply) : filtered(reason(ply), now));
    let told = new Map(); // ply -> its reason among the notes, while you play from memory

    const save = async (ply, g) => {
      const card = cards.get(ply) && await getSrs(cards.get(ply));
      if (!card) return;
      await grade(card, g);
      if (g !== 'again') answered.add(card.key);
    };

    const advance = () => {
      if (destroyed) return;
      const step = run.next();
      if (!step) { done(item, line, steps, run); return; }
      if (step.stage) { stage(step.stage); return; }
      if (step.how === 'auto') { auto(step.ply); return; }
      question(step);
    };

    const stage = (s) => {
      const set = () => {
        // Back to an earlier position, or the first one: what you planned no longer fits.
        if (s.start !== null && (s.start !== at || !run.stage)) { at = s.start; board.cancelMove(); place(steps, side, at, { wait: true }); }
      };
      const head = { part: ['Now you', 'Play those moves again without the explanations.'], recall: run.stage ? ['From memory', 'The whole line from the first move. Hint is there if you need it.'] : null, repair: ['Once more', 'The moves you missed.'] }[s.kind];
      if (!head) { set(); board.pause(advance, 350); return; }
      // The explanations go away now, so this waits until you have read them.
      const go = () => { board.clearPause(); say(''); told = new Map(); clear(ask); clear(controls); set(); board.pause(advance, 350); };
      clear(ask).append(h('b', {}, `${head[0]}. `), head[1]);
      clear(controls).append(h('button', { class: 'btn accent', onclick: go }, 'Go on'));
      notes.settle();
      board.pause(go);
    };

    // A move that is played out: your opponent's, or one of yours you know well.
    const auto = (ply) => {
      at = ply;
      place(steps, side, at, { wait: run.goesOn(ply) });
      moveSound(steps[ply].san);
      const upcoming = run.stages[run.stage].moves[run.at];
      board.pause(advance, upcoming && upcoming.how !== 'auto' ? PAUSE.reply : PAUSE.known);
    };

    // The opponent's move and yours, each with its reason.
    const teach = (ply) => {
      const prev = steps[ply - 1];
      notes.add(ply > 1 ? line2(prev.text ? `${prev.number}${prev.san}${prev.mark}` : `${sideName(!white)} played ${prev.number}${prev.san}${prev.mark}.`, prev.text, prev.mark ? 'theirs slip' : 'theirs') : '', mine(steps[ply], steps[ply].text));
    };

    const question = ({ ply, how }) => {
      if (at !== ply - 1) { at = ply - 1; board.cancelMove(); } // another position: not the one you planned a move for
      const step = steps[ply];
      const prev = steps[ply - 1];
      const teaching = how === 'learn';
      title.textContent = teaching ? line.name : untold;
      let clean = true;
      let tries = 0;
      let hints = 0;
      let over = false;
      open = ply;
      const reset = () => place(steps, side, ply - 1, { shapes: shapes(), onMove });
      const arrow = { orig: step.from, dest: step.to, brush: 'green' };
      const shapes = () => (hints > 1 || (teaching && hints) ? [arrow] : hints ? [{ orig: step.from, brush: 'green' }] : teaching ? prev.shapes : []);

      const theirs = ply > 1 ? `${sideName(!white)} played ${prev.number}${prev.san}${prev.mark}.` : '';
      if (teaching) {
        teach(ply);
        clear(ask).append(h('b', {}, `${sayMove(step)}.`));
      } else {
        for (const [p, el] of told) { const now = mine(steps[p], reason(p, ply - 1)); if (now.textContent !== el.textContent) { el.replaceWith(now); told.set(p, now); } }
        notes.add(theirs ? h('p', { class: 'theirs' }, theirs) : '');
        clear(ask).append(h('b', {}, how === 'warm' ? 'You know this one. Your move?' : 'What do you play?'));
        // Your repertoire has several answers here (Evans or Dubov's gambit): the line goes on with one of them, and
        // another() asks for that one when you play one of the rest.
        const card = line.own.find((o) => o.at === ply - 1).card;
        if (card && cardMoves(card).length > 1) clear(ask).append(h('span', { class: 'line-fork' }, `Your repertoire has ${cardMoves(card).length} moves here. This line uses one. `), h('b', {}, 'What do you play?'));
      }

      const hint = () => {
        if (over) return;
        hints++;
        if (!teaching) { clean = false; streak.miss(); }
        reset();
        if (!teaching && hints === 1) clear(ask).append(h('b', {}, `Move the ${sayPiece(step)} on ${step.from}.`));
        if (hints > 1 || teaching) { clear(ask).append(h('b', {}, `${sayMove(step)}.`)); hintBtn.disabled = true; }
      };
      const hintBtn = h('button', { class: 'btn', onclick: hint }, 'Hint');

      const onMove = async (from, to) => {
        const fen = steps[ply - 1].fen;
        const promotion = isPromotion(fen, from, to) ? await pickPromotion(side) : undefined;
        if (promotion === null) { reset(); return; }
        const mv = new Chess(fen).move({ from, to, promotion });
        const uci = mv.from + mv.to + (mv.promotion || '');
        if (uci !== step.uci) {
          const card = line.own.find((o) => o.at === ply - 1).card;
          if (card && cardMoves(card).some((m) => m.uci === uci)) another(mv); else wrong(mv, fen);
          return;
        }
        over = true;
        open = 0;
        if (engineBusy) { engine.stop('line'); engineBusy = false; }
        at = ply;
        run.answered({ ply, how }, clean);
        if (item.kind === 'learn') saveLine(line, { at, run: run.save(), fresh: item.fresh });
        showProgress(run.progress);
        place(steps, side, ply, { shapes: teaching ? step.shapes : [], badge: '✓', wait: run.goesOn(ply) });
        hintBtn.disabled = true;
        const fromMemory = how !== 'learn' && how !== 'warm';
        moveSound(step.san);
        if (clean && fromMemory) sound('right', streak.right());
        pulse(host, step.to, side, true);
        if (fromMemory) {
          if (!clean && how !== 'repair') await save(ply, 'again');
          else await save(ply, 'good');
          if (how !== 'repair' && run.stages[run.stage].kind !== 'part') await setSetting('reviewLog', logReview(await getSetting('reviewLog', {})));
        }
        if (destroyed) return;
        if (!teaching) {
          clear(ask).append(h('b', { class: 'ok' }, `✓ ${step.number}${step.san}`), clean && fromMemory ? streak.badge() : '');
          told.set(ply, mine(step, reason(ply)));
          notes.change(theirs ? h('p', { class: 'theirs' }, theirs) : '', told.get(ply));
        } else notes.settle(true);
        // A missed move stays on the board until you have read why it is right: you go on, or make your next move.
        if (!clean && !teaching) { clear(controls).append(h('button', { class: 'btn accent', onclick: () => { board.clearPause(); advance(); } }, 'Go on')); board.pause(advance); return; }
        board.pause(advance, PAUSE.right);
      };

      // Another move of your repertoire is no mistake, but it belongs to another line. From memory you look for this
      // line's move yourself: it is named only if a lesson or a hint has shown it already.
      const another = (mv) => {
        board.pause(() => { if (open === ply) reset(); }, 450);
        if (!teaching) notes.change(theirs ? h('p', { class: 'theirs' }, theirs) : ''); // no longer about the wrong move before
        clear(ask).append(`${mv.san} is in your repertoire too, but this line goes another way. `,
          h('b', {}, teaching || hints > 1 ? `${sayMove(step)}.` : hints ? `Move the ${sayPiece(step)} on ${step.from}.` : 'What else do you play here?'));
      };

      const wrong = async (mv, fen) => {
        tries++;
        sound('wrong');
        pulse(host, mv.to, side, false);
        if (!teaching) streak.miss();
        board.pause(() => { if (open === ply) reset(); }, 450);
        if (teaching) { clear(ask).append(h('span', { class: 'bad' }, `That was ${mv.san}. `), h('b', {}, `${sayMove(step)}.`)); return; }
        const first = clean;
        clean = false;
        if (tries > 1) { hints = 2; hintBtn.disabled = true; clear(ask).append(h('b', {}, `${sayMove(step)}.`)); }
        const checking = h('p', { class: 'muted' }, `Checking ${mv.san}…`);
        notes.change(h('p', { class: 'bad' }, `✗ ${mv.san} isn’t the move here.${tries > 1 ? ' Follow the arrow.' : ' Try again.'}`), checking);
        if (first && cards.get(ply)) { const card = await getSrs(cards.get(ply)); if (card) await putSrs(noteMistake(card, mv.san)); }
        engineBusy = true;
        const why = await whyWrong(fen, mv, 'line');
        if (!checking.isConnected) return;
        if (why) { checking.textContent = why; checking.className = ''; } else checking.remove();
      };

      // Look back at what was played, and return to the question.
      let look = ply - 1;
      const look2 = (d) => {
        if (over) return;
        const to = Math.min(ply - 1, Math.max(0, look + d));
        if (to === look) return;
        if (look === ply - 1) saved = [notes.keep(), [...ask.childNodes]];
        look = to;
        prevBtn.disabled = look === 0;
        nextBtn.disabled = look === ply - 1;
        hintBtn.disabled = look !== ply - 1 || hints > 1 || (teaching && hints > 0);
        if (look === ply - 1) { reset(); saved[0](); clear(ask).append(...saved[1]); return; }
        const s = steps[look];
        place(steps, side, look, { shapes: teaching ? s.shapes : [] });
        say(look ? line2('', teaching ? s.text : reason(look, ply - 1)) : h('p', {}, 'The starting position.'));
        clear(ask).append(h('b', {}, look ? `${s.number}${s.san}${s.mark}` : 'Start'));
      };
      let saved = null;
      const prevBtn = h('button', { class: 'btn icon', 'data-step': '-1', 'aria-label': 'Look back', title: 'Look back', html: ICONS.prev, disabled: ply < 2, onclick: () => look2(-1) });
      const nextBtn = h('button', { class: 'btn icon', 'data-step': '1', 'aria-label': 'Forward', title: 'Forward', html: ICONS.next, disabled: true, onclick: () => look2(1) });
      clear(controls).append(hintBtn, prevBtn, nextBtn);
      notes.settle(); // the question and the buttons have taken their room
      reset();
    };

    if (from) {
      say(''); clear(ask); clear(controls);
      showProgress(run.progress);
      place(steps, side, at, { wait: true });
      for (const m of run.stages[run.stage].moves.slice(0, run.at)) if (m.how === 'learn') teach(m.ply); // what you have read
    }
    advance();
  }

  // ---- The end of a line -------------------------------------------------------------------

  async function done(item, line, steps, run) {
    title.textContent = line.name;
    const final = steps.at(-1);
    const whole = item.kind === 'learn' || item.until === line.own.at(-1).at;
    tally = { right: tally.right + run.right, asked: tally.asked + run.asked };
    showProgress(1);
    clear(ask);
    const perfect = run.right === run.asked;
    sound(perfect ? 'perfect' : 'done');
    const finish = (name, note = '', xp = '') => h('div', { class: 'finish' }, scoreRing(run.right, run.asked), h('div', {}, h('h2', {}, name), h('p', { class: 'muted' }, `${run.right} of ${run.asked} first try${note}`, xp)));
    if (item.kind === 'review') {
      const next = items[n + 1];
      // The next review may be a line that goes on from here.
      const last = whole ? final : steps[item.until + 1];
      const text = next?.kind === 'review' || !whole ? withoutPlans(last.text, { fen: last.fen, side: line.side, played: steps.slice(1, steps.indexOf(last) + 1).map((s) => s.san) }) : last.text;
      say(finish(perfect ? 'Remembered' : 'Line done'), text ? line2('', text) : '');
      clear(controls).append(h('button', { class: 'btn accent', onclick: () => start(n + 1) }, !next ? 'Finish' : next.kind === 'learn' ? 'Now a new line' : 'Next line'));
      return;
    }
    await clearLine();
    celebrate(perfect ? 60 : 30);
    if (item.fresh) await logPlan('lines');
    await updatePath(line.unit, { paused: false });
    const [next, game, then] = await Promise.all([nextAfter(line), gameOf(line), onward()]);
    if (!destroyed) learned(line, steps, finish, next, game, then, rewardNote({ short: true }));
  }

  function learned(line, steps, finish, next, game, then, note) {
    const final = steps.at(-1);
    const v = final.cp === null ? null : verdict(final.cp);
    place(steps, line.side, steps.length - 1, { shapes: final.shapes });
    clear(ask);
    say(finish('Line learned', v ? ` · ${v.text}` : '', note), final.text ? line2('', final.text) : '',
      game ? h('button', { class: 'line-game', onclick: () => replay(line, game, () => learned(line, steps, finish, next, game, then, note)) },
        h('span', {}, game.whole ? 'Played in ' : `First ${count(Math.ceil(game.shared / 2), 'move')} in `, h('b', {}, `${game.white} – ${game.black}, ${game.year}`)), h('span', { class: 'chev' }, '›')) : '');
    const another = (name, cls) => h('button', { class: `btn ${cls}`, onclick: () => { items.splice(n + 1, 0, { line: next.line, kind: 'learn' }); start(n + 1); } }, name);
    // Today's training goes on with its next step; elsewhere you stay with the lines.
    if (then) { clear(controls).append(h('button', { class: 'btn accent', onclick: then.go }, `Next: ${then.name}`), next ? another('Another line', '') : ''); return; }
    clear(controls).append(
      next ? another(`Next line (${next.place})`, 'accent')
        : h('button', { class: 'btn accent', onclick: () => leave() }, 'Done'),
      h('button', { class: 'btn', onclick: () => navigate('play', { opening: line.unit }) }, 'Try it in a game'));
  }

  async function gameOf(line) {
    if (!line.game) return null;
    const [id, at, shared] = line.game;
    const g = (await loadCourse()).games[id];
    return g && { at, shared, whole: shared === line.sans.length, white: surname(g[0]), black: surname(g[1]), event: g[2], year: g[4], result: g[5], sans: g[6].split(' ') };
  }

  // The master game, from the position where it is the same as the line.
  function replay(line, game, close) {
    const moves = mainline(treeFromMoves(game.sans)).map((m) => ({ fen: m.fen, san: m.san, number: `${Math.ceil(m.ply / 2)}${m.ply % 2 ? '.' : '...'}`, uci: m.uci, from: m.uci?.slice(0, 2), to: m.uci?.slice(2, 4), mark: '', cp: null }));
    let ply = game.at;
    const btn = (label, d, html) => h('button', { class: 'btn icon', 'data-step': d, 'aria-label': label, title: label, html, onclick: () => go(ply + d) });
    const prev = btn('Back', -1, ICONS.prev);
    const next = btn('Forward', 1, ICONS.next);
    const go = (to) => {
      ply = Math.min(moves.length - 1, Math.max(0, to));
      place(moves, line.side, ply);
      prev.disabled = ply === 0;
      next.disabled = ply === moves.length - 1;
      clear(ask).append(h('b', {}, ply ? `${moves[ply].number}${moves[ply].san}` : 'Start'), ply === moves.length - 1 ? ` · ${game.result}` : ply === game.at ? ' · the game goes on from here' : '');
    };
    say(h('h2', {}, `${game.white} – ${game.black}`), h('p', { class: 'muted' }, [game.event, game.year, game.result].filter(Boolean).join(' · ')), h('p', {}, 'Step through it and watch where each side puts the pieces after the opening.'));
    clear(controls).append(h('button', { class: 'btn', onclick: close }, 'Back to line'), prev, next);
    go(ply);
  }

  async function finishAll() {
    const days = activeDays(await getSetting('reviewLog', {}), await getSetting('planLog', {}));
    const [then, rest] = await Promise.all([onward(), more()]);
    if (destroyed) return;
    const stat = (value, label) => h('div', {}, h('b', {}, String(value)), h('span', { class: 'muted' }, label));
    clear(ask);
    screen.classList.add('wordy'); // the numbers need more room than the board does
    title.textContent = '';
    showProgress(1);
    say(h('div', { class: 'finish' }, scoreRing(tally.right, tally.asked), h('div', {}, h('h2', {}, 'Session done'), h('p', { class: 'muted' }, `${count(items.length, 'line')} played from memory`, rewardNote({ short: true })))),
      h('div', { class: 'finish-stats' }, stat(`${tally.right}/${tally.asked}`, 'first try'), stat(streak.best, 'in a row'), stat(streakDays(days), 'day streak')),
      rest ? h('p', { class: 'finish-rest' }, rest.text) : '',
      weekStrip(days));
    // Today's training goes on with its next step; what is still due can wait, or be played now.
    clear(controls).append(then ? h('button', { class: 'btn accent', onclick: then.go }, `Next: ${then.name}`) : '',
      rest ? h('button', { class: `btn ${then ? '' : 'accent'}`, onclick: rest.go }, rest.name) : '',
      then && rest ? '' : h('button', { class: `btn ${then || rest ? '' : 'accent'}`, onclick: () => leave() }, 'Done'));
  }

  start(0);
  return { destroy() { destroyed = true; engine.stop('line'); window.removeEventListener('keydown', onKey); notes.destroy(); board.destroy(); } };
}

const sayPiece = (step) => ({ p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }[step.piece]);
