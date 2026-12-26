// Drill tab: spaced repetition over repertoire positions, played along their lines, plus
// "lesson" mode for one chapter (play through every line, finding your side's moves).
import { Chessground } from 'chessground';
import { Chess } from 'chess.js';
import { h, clear, toast, remeasureOnTouch } from '../ui.js';
import {
  dueCards, grade, srsStats, legalDests, syncSrsFromChapters, drillPositions, cardMoves,
  troubleSpots, noteMistake, logReview, reviewsToday, streakDays,
} from '../srs.js';
import { getChapter, allChapters, allSrs, putSrs, getSetting, setSetting } from '../db.js';
import { parseGame, walkTree, fenKey } from '../pgn.js';
import { learnOrder } from '../learnOrder.js';
import { DrillSession } from '../session.js';
import { guideNotes } from '../guideDrills.js';
import { loadGuides } from '../guides.js';
import { engine } from '../engine.js';
import { explainWrongMove } from '../review.js';
import { isPromotion, pickPromotion } from '../promotion.js';
import { GROUPS, SECTIONS, section, children } from '../openingMap.js';
import { loadSectionIndex, sectionChapterIds } from '../sectionIndex.js';
import { loadPath, pathCards, unit } from '../path.js';
import { planPosition } from './today.js';
import { richText } from '../glossary.js';

// Sections in map order with their depth (top-level sections first, then their sub-sections).
function mapRows() {
  const out = [];
  const add = (s, depth) => { out.push({ s, depth }); for (const c of children(s.id)) add(c, depth + 1); };
  for (const g of GROUPS) for (const s of SECTIONS.filter((x) => x.group === g.id && !x.parent)) add(s, 0);
  return out;
}

const CONTEXT_PLIES = 6; // how many moves before the position are played out on the board

export function drillView(root, params, navigate) {
  let cg = null;
  let destroyed = false;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!destroyed) fn(); }, ms); timers.add(t); };

  // Where a session returns to: the page that started it, or the drill page.
  const leave = () => (params.back ? navigate(params.back) : home());

  async function home() {
    if (cg) { cg.destroy(); cg = null; }
    clear(root);
    await syncSrsFromChapters();
    const st = await srsStats();
    const cards = await allSrs();
    const chapters = (await allChapters()).filter((c) => c.kind === 'repertoire');
    const idx = await loadSectionIndex();
    // Sections that have drill positions, in map order.
    const sectionRows = mapRows().filter(({ s }) => idx.total(s.id).cards > 0);
    const log = await getSetting('reviewLog', {});
    const goal = await getSetting('dailyGoal', 20);
    const today = reviewsToday(log);
    const streak = streakDays(log);
    const opt = async (key, label, fallback) => {
      const box = h('input', { type: 'checkbox', checked: await getSetting(key, fallback) });
      box.addEventListener('change', () => setSetting(key, box.checked));
      return h('label', { class: 'small check' }, box, ` ${label}`);
    };
    const pick = h('select', { class: 'select' },
      h('option', { value: '' }, 'The openings you are learning'),
      h('option', { value: 'color:white' }, 'White openings you are learning'),
      h('option', { value: 'color:black' }, 'Black openings you are learning'),
      h('optgroup', { label: 'Opening Map sections' }, ...sectionRows.map(({ s, depth }) => h('option', { value: `section:${s.id}` }, `${'  '.repeat(depth)}${s.name}`))),
      h('optgroup', { label: 'Chapters' },
      ...chapters.map((c) => h('option', { value: c.id }, c.name))));
    const trouble = troubleSpots(cards, 8);
    const path = await loadPath();
    const ready = pathCards(path.units, path.state);

    root.append(
      h('div', { class: 'card' },
        h('h2', {}, 'Spaced-repetition drill'),
        h('div', { class: 'goal' },
          h('div', { class: 'goal-text' }, h('b', {}, `${today} / ${goal}`), ' reviews today',
            streak ? h('span', { class: 'streak' }, ` · 🔥 ${streak} day${streak === 1 ? '' : 's'} in a row`) : ''),
          h('div', { class: 'progress' }, h('div', { style: { width: `${Math.min(100, (100 * today) / goal)}%` } }))),
        h('div', { class: 'stats' },
          stat(ready.due.length, 'due now'), stat(ready.fresh.length, 'new'), stat(st.learned, 'learned'), stat(st.total, 'in the app')),
        h('p', { class: 'muted small' }, 'Sessions use the openings you have started on the Today page. Pick any other opening below to drill it anyway.'),
        pick,
        h('div', { class: 'opts' },
          await opt('drillContext', 'Play out the moves leading to each position', true),
          await opt('drillFlow', 'Carry on along the line after a correct move', true)),
        h('div', { class: 'btnrow' },
          h('button', { class: 'btn accent', onclick: () => startSession(pick.value) }, ready.due.length ? `Review ${ready.due.length} due` : 'Learn new moves')),
      ),
      trouble.length ? h('div', { class: 'card' },
        h('h2', {}, 'Trouble spots'),
        h('p', { class: 'muted small' }, 'Positions you have missed most. Drilling them now does not wait for their due date.'),
        ...trouble.map((c) => h('div', { class: 'trouble' },
          h('span', {}, lineText(c), ' ', h('b', {}, '?')),
          h('span', { class: 'muted small' }, `missed ${c.lapses}×${c.mistakes && c.mistakes.length ? ` · last tried ${c.mistakes.at(-1).san}` : ''} · answer ${cardMoves(c).map((m) => m.san).join(' / ')}`))),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn', onclick: () => runSession(trouble, 'Trouble spots') }, `Drill ${trouble.length} trouble spots`))) : '',
      h('div', { class: 'card' },
        h('h2', {}, 'By opening'),
        h('p', { class: 'muted small' }, 'Each opening includes its sub-variations. Tap one to drill it.'),
        ...sectionRows.map(({ s, depth }) => {
          const t = idx.total(s.id);
          return h('div', { class: `chapter-progress d${Math.min(depth, 2)}`, onclick: () => startSession(`section:${s.id}`) },
            h('div', { class: 'cp-head' }, h('span', {}, s.focus && depth === 0 ? '★ ' : '', s.name),
              h('span', { class: 'muted small' }, `${t.learned}/${t.cards}`, t.due ? h('span', { class: 'badge warn' }, `${t.due} due`) : '')),
            h('div', { class: 'progress' }, h('div', { style: { width: `${(100 * t.learned) / t.cards}%` } })));
        })),
      h('div', { class: 'card' },
        h('h2', {}, 'Lesson mode'),
        h('p', { class: 'muted' }, 'Play through every line of one chapter in order. Best for Plans chapters and new repertoire chapters.'),
        lessonPick(),
      ),
    );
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

  function resetBoard(fen, lastUci, color) {
    if (destroyed || !cg) return;
    cg.set({ fen, turnColor: color, lastMove: lastUci ? [lastUci.slice(0, 2), lastUci.slice(2, 4)] : undefined, movable: { color, dests: legalDests(fen) } });
  }

  function stat(n, label) { return h('div', { class: 'stat' }, h('b', {}, String(n)), h('span', {}, label)); }

  function lessonPick() {
    const sel = h('select', { class: 'select' });
    allChapters().then((list) => list.filter((c) => c.kind !== 'game' && c.set !== 'library').forEach((c) => sel.append(h('option', { value: c.id }, `${c.set === 'plans' ? 'Plan' : c.orientation === 'white' ? 'White' : 'Black'} · ${c.name}`))));
    return h('div', {}, sel, h('div', { class: 'btnrow' }, h('button', { class: 'btn', onclick: () => lesson(sel.value) }, 'Start lesson')));
  }

  function boardShell(title) {
    clear(root);
    const host = h('div', { class: 'cg-board-host' });
    const info = h('div', { class: 'drill-info play-text' });
    const controls = h('div', { class: 'btnrow play-controls' });
    root.append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: () => { engine.stop('drill'); for (const t of timers) clearTimeout(t); timers.clear(); cg && cg.destroy(); cg = null; leave(); } }, params.back ? '‹ Today' : '‹ Drill'), h('div', { class: 'spacer' }), h('span', { class: 'muted play-title' }, title)),
      h('div', { class: 'study-grid play-screen' }, h('div', { class: 'board-col' }, h('div', { class: 'cg-wrap-outer' }, host)), h('div', { class: 'side-col' }, info, controls)),
    );
    if (cg) cg.destroy();
    cg = Chessground(host, { coordinates: true, animation: { duration: 200 }, movable: { free: false, showDests: true }, premovable: { enabled: false } });
    remeasureOnTouch(host, cg);
    return { info, controls };
  }

  async function startSession(filter, { keys = null, title = '', guide = null } = {}) {
    if (!keys && (!filter || filter.startsWith('color:'))) {
      const { units, state, order } = await loadPath();
      const { due, fresh } = pathCards(units, state, { order, side: filter.slice(6) || null });
      const cards = [...due, ...fresh.slice(0, 10).map((f) => f.card)].slice(0, 40);
      if (!cards.length) { toast('Nothing due, and no new moves left in the openings you have started. Start another one on the Today page.', 5000); return; }
      await runSession(cards, `${cards.length} positions`, guide);
      return;
    }
    let opts = {};
    let label = title;
    if (keys) opts.keys = keys;
    else if (filter.startsWith('section:')) {
      const id = filter.slice(8);
      opts.chapterIds = sectionChapterIds(await loadSectionIndex(), id);
      label = section(id)?.name || '';
      if (!opts.chapterIds.length) { toast(`No repertoire chapters in ${label} yet`); return; }
    } else if (filter) opts.chapterIds = [filter];
    const idx = await loadSectionIndex();
    const orderOf = new Map((await allChapters()).map((c, i) => [c.id, c.order ?? i]));
    const order = learnOrder({ sectionOf: idx.chapterSectionOf, orderOf, chapterIds: opts.chapterIds });
    const cards = await dueCards({ ...opts, order, limit: 40, includeNew: 10 });
    if (!cards.length) { toast('Nothing due here. Come back later, or pick another opening.'); return; }
    await runSession(cards, `${label ? `${label} · ` : ''}${cards.length} positions`, guide);
  }

  // Why the moves of a card are played: the guides' explanation of the position after `uci`,
  // else the chapter's own note, else nothing.
  function reasonFor(card, uci, notes) {
    const ch = new Chess(card.fen);
    ch.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const note = notes[card.color].get(fenKey(ch.fen()));
    if (note) return note;
    return { text: uci === card.uci ? card.comment : '', shapes: [] };
  }

  // Ask the engine why a wrong move fails. Null if it can't say.
  async function whyWrong(fen, mv) {
    try {
      await engine.start(await getSetting('engineKind', 'lite'), await getSetting('bridgeUrl', 'ws://localhost:8765'));
      const after = new Chess(fen);
      after.move(mv.san);
      if (after.isGameOver()) return null;
      const [before] = await engine.analyse(fen, { depth: 13, owner: 'drill' });
      if (!before) return null; // stopped: another move or question since
      const [reply] = await engine.analyse(after.fen(), { depth: 13, owner: 'drill' });
      return reply ? explainWrongMove(fen, { san: mv.san, uci: mv.from + mv.to + (mv.promotion || '') }, before, reply) : null;
    } catch (e) { return null; }
  }

  async function runSession(cards, title, guide = null, plan = null) {
    const showContext = await getSetting('drillContext', true);
    const flow = await getSetting('drillFlow', true);
    const notes = await loadGuides().catch(() => []).then((guides) => Object.fromEntries(['white', 'black'].map((side) => [side, guideNotes(guides, { side, first: guide })])));
    if (destroyed) return;
    const session = new DrillSession(cards, { flow });
    const { info, controls } = boardShell(title);

    const finish = async () => {
      const log = await getSetting('reviewLog', {});
      if (destroyed) return;
      const { right, passed, chained } = session;
      clear(info).append(h('h2', {}, 'Session done'),
        h('p', {}, `${right} / ${passed} right first time${chained ? `; ${chained} played on along their line` : ''}.`),
        h('p', { class: 'muted' }, `${reviewsToday(log)} reviews today · ${streakDays(log)}-day streak`),
        plan ? h('div', { class: 'comment' }, h('b', {}, `The plan: ${unit(plan).name}`), h('p', {}, ...richText(unit(plan).plan.text))) : '');
      // The session ends on the board with what to do once the opening is over.
      controls.closest('.play-screen').classList.toggle('wordy', !!plan); // the plan needs more room than the board
      if (plan) cg.set({ ...planPosition(unit(plan)), movable: { color: undefined } });
      clear(controls).append(h('button', { class: 'btn accent', onclick: leave }, params.back ? 'Back to Today' : 'Back'),
        plan ? h('button', { class: 'btn', onclick: () => navigate('play', { opening: plan }) }, 'Try it in a game') : '');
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
      const learning = step.mode === 'learn';
      const color = card.color;
      const moves = cardMoves(card);
      const side = color === 'white' ? 'White' : 'Black';
      let missed = false;
      let answered = false;
      const status = learning ? 'New move' : step.again ? 'Once more' : 'Your turn';
      const line = card.line || [];
      const heading = h('h3', {}, learning ? `${side} plays ${moves.map((m) => m.san).join(' or ')}` : `${side} to move: find your repertoire move`);
      clear(info).append(
        h('div', { class: 'muted play-status' }, h('b', { class: `drill-mode ${learning ? 'learn' : ''}` }, status), ` · ${session.passed} / ${session.total} done · ${card.chapterName}`),
        h('div', { class: 'drill-line' }, lineText(card)), heading);
      info.scrollTop = 0;
      clear(controls);
      const feedback = h('div', { class: 'drill-feedback', 'aria-live': 'polite' });
      const why = h('div', { class: 'drill-why', 'aria-live': 'polite' });
      const arrows = () => moves.map((m) => ({ orig: m.uci.slice(0, 2), dest: m.uci.slice(2, 4), brush: 'green' }));
      const reasonBox = (uci) => { const r = reasonFor(card, uci, notes); return r.text ? h('div', { class: 'comment' }, ...richText(r.text)) : ''; };

      const ask = () => {
        if (destroyed) return;
        if (learning) {
          feedback.append(h('div', { class: 'muted small' }, 'Play the move on the board. You’ll be tested on it shortly.'));
          info.append(reasonBox(moves[0].uci), feedback);
          controls.append(h('button', { class: 'btn', onclick: () => present(session.skipLesson(step)) }, 'I know this, test me'));
        } else {
          info.append(feedback, why);
          controls.append(h('button', { class: 'btn', onclick: () => reveal() }, 'Show answer'));
        }
        cg.set({
          fen: card.fen, orientation: color, turnColor: color,
          lastMove: card.prevUci ? [card.prevUci.slice(0, 2), card.prevUci.slice(2, 4)] : undefined,
          drawable: { autoShapes: learning ? arrows() : [] },
          movable: { color, dests: legalDests(card.fen), events: { after: onMove } },
        });
      };

      let revealed = false;
      const reveal = () => {
        // Show the answer once; the move can then be played on the board as usual.
        if (revealed) return;
        revealed = true;
        missed = true;
        resetBoard(card.fen, card.prevUci, color); // a wrong move may still be on the board
        engine.stop('drill');
        clear(why);
        heading.remove();
        cg.set({ drawable: { autoShapes: arrows() } });
        clear(feedback).append(h('div', { class: 'answer' }, `Answer: ${moves.map((m) => m.san).join(' / ')} (play it on the board)`), reasonBox(moves[0].uci));
        const b = controls.querySelector('button');
        if (b) { b.disabled = true; b.textContent = 'Answer shown'; }
      };

      const wrong = async (mv) => {
        later(() => { if (!answered) resetBoard(card.fen, card.prevUci, color); }, 500);
        if (learning) { clear(feedback).append(h('div', { class: 'bad' }, `That was ${mv.san}. Follow the arrow.`)); return; }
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
        if (promotion === null) { resetBoard(card.fen, card.prevUci, color); return; }
        const mv = new Chess(card.fen).move({ from, to, promotion });
        const uci = mv.from + mv.to + (mv.promotion || '');
        if (!moves.some((m) => m.uci === uci)) { wrong(mv); return; }
        answered = true;
        const others = moves.filter((m) => m.uci !== uci).map((m) => m.san);
        const reason = reasonFor(card, uci, notes);
        cg.set({ movable: { color: undefined }, drawable: { autoShapes: reason.shapes } });
        clear(controls);
        if (learning) {
          clear(feedback).append(h('div', { class: 'ok' }, `✓ ${mv.san}`));
          session.taught(step);
          controls.append(h('button', { class: 'btn accent', onclick: () => go(uci) }, 'Next'));
          return;
        }
        heading.remove(); // the result takes its place
        info.scrollTop = 0;
        clear(feedback).append(h('div', { class: 'ok' }, `✓ ${mv.san}${others.length ? ` (also in your repertoire: ${others.join(', ')})` : ''}`), reason.text ? h('div', { class: 'comment' }, ...richText(reason.text)) : '');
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
      const from = continued ? Math.max(0, fens.length - 2) : showContext ? Math.max(0, fens.length - 1 - CONTEXT_PLIES) : fens.length - 1;
      cg.set({ orientation: color, fen: fens[from], lastMove: undefined, movable: { color: undefined }, drawable: { autoShapes: [] } });
      const play = (i) => {
        if (i >= fens.length - 1) { ask(); return; }
        const m = line[i];
        cg.move(m.uci.slice(0, 2), m.uci.slice(2, 4));
        cg.set({ fen: fens[i + 1], lastMove: [m.uci.slice(0, 2), m.uci.slice(2, 4)] });
        later(() => play(i + 1), 420);
      };
      later(() => play(from), continued ? 250 : 350);
    };

    present(session.next());
  }

  // Lesson: walk every root-to-leaf line of a chapter; user plays their side.
  async function lesson(chapterId) {
    const ch = await getChapter(chapterId);
    if (!ch) return;
    const { root: tree } = parseGame(ch.pgn);
    const myColor = ch.orientation === 'black' ? 'b' : 'w';
    const lines = [];
    const walk = (n, path) => { if (!n.children.length) { lines.push(path); return; } for (const c of n.children) walk(c, [...path, c]); };
    walk(tree, []);
    const { info, controls } = boardShell(`Lesson · ${ch.name}`);
    let li = 0, mistakes = 0;
    const playLine = () => {
      if (destroyed) return;
      if (li >= lines.length) { clear(info).append(h('h2', {}, 'Lesson complete'), h('p', {}, `${lines.length} line(s), ${mistakes} mistake(s).`)); clear(controls).append(h('button', { class: 'btn accent', onclick: home }, 'Back')); return; }
      const line = lines[li];
      let k = 0;
      // find where the user's job starts (first point where this line differs from previous)
      const step = () => {
        if (destroyed) return;
        if (k >= line.length) { info.append(h('div', { class: 'ok' }, 'Line complete')); li++; setTimeout(playLine, 900); return; }
        const node = line[k];
        const parentFen = k === 0 ? tree.fen : line[k - 1].fen;
        const stm = parentFen.split(' ')[1];
        const prev = k === 0 ? null : line[k - 1];
        if (stm !== myColor) {
          // opponent move: auto-play
          cg.set({ fen: node.fen, lastMove: [node.uci.slice(0, 2), node.uci.slice(2, 4)], turnColor: stm === 'w' ? 'black' : 'white', movable: { color: undefined } });
          if (node.comment) clear(info).append(h('div', { class: 'muted' }, `Line ${li + 1} / ${lines.length}`), h('div', { class: 'comment' }, node.comment));
          k++;
          setTimeout(step, 450);
          return;
        }
        const color = stm === 'w' ? 'white' : 'black';
        cg.set({
          fen: parentFen, orientation: ch.orientation, turnColor: color,
          lastMove: prev ? [prev.uci.slice(0, 2), prev.uci.slice(2, 4)] : undefined,
          drawable: { autoShapes: [] },
          movable: {
            color, dests: legalDests(parentFen),
            events: {
              after: async (from, to) => {
                const promotion = await promotionFor(parentFen, from, to);
                if (promotion === null) { resetBoard(parentFen, prev && prev.uci, color); return; }
                const c = new Chess(parentFen);
                const mv = c.move({ from, to, promotion });
                if (mv.from + mv.to + (mv.promotion || '') === node.uci) {
                  clear(info).append(h('div', { class: 'muted' }, `Line ${li + 1} / ${lines.length}`), h('div', { class: 'ok' }, `✓ ${node.san}`), node.comment ? h('div', { class: 'comment' }, node.comment) : '');
                  k++;
                  setTimeout(step, 350);
                } else {
                  mistakes++;
                  info.append(h('div', { class: 'bad' }, `✗ ${mv.san}. Try again.`));
                  info.scrollTop = info.scrollHeight;
                  clear(controls).append(h('button', { class: 'btn', onclick: () => cg.set({ drawable: { autoShapes: [{ orig: node.uci.slice(0, 2), dest: node.uci.slice(2, 4), brush: 'green' }] } }) }, 'Hint'));
                  later(() => cg.set({ fen: parentFen, turnColor: color, lastMove: prev ? [prev.uci.slice(0, 2), prev.uci.slice(2, 4)] : undefined, movable: { color, dests: legalDests(parentFen) } }), 500);
                }
              },
            },
          },
        });
      };
      // fast-forward the shared prefix with the previous line
      if (li > 0) {
        const prevLine = lines[li - 1];
        while (k < line.length && k < prevLine.length - 1 && prevLine[k] === line[k]) k++;
        const at = k === 0 ? tree : line[k - 1];
        cg.set({ fen: at.fen, orientation: ch.orientation });
      } else cg.set({ fen: tree.fen, orientation: ch.orientation });
      clear(controls);
      step();
    };
    playLine();
  }

  if (params.cards) runSession(params.cards, params.title, null, params.plan);
  else if (params.keys) startSession('', params).then(() => { if (!cg) home(); });
  else if (params.section) syncSrsFromChapters().then(() => startSession(`section:${params.section}`)).then(() => { if (!cg) home(); });
  else if (params.lessonChapter) lesson(params.lessonChapter);
  else home();

  return { busy: () => !!cg, destroy() { destroyed = true; engine.stop('drill'); for (const t of timers) clearTimeout(t); if (cg) cg.destroy(); } };
}

export { drillPositions, walkTree };
