// Drill tab: spaced repetition over repertoire positions, played along their lines, plus
// "lesson" mode for one chapter (play through every line, finding your side's moves).
import { Chessground } from 'chessground';
import { Chess } from 'chess.js';
import { h, clear, toast } from '../ui.js';
import {
  dueCards, grade, srsStats, legalDests, syncSrsFromChapters, drillPositions, cardMoves,
  nextInLine, troubleSpots, noteMistake, logReview, reviewsToday, streakDays,
} from '../srs.js';
import { getChapter, allChapters, allSrs, putSrs, getSetting, setSetting } from '../db.js';
import { parseGame, walkTree } from '../pgn.js';
import { isPromotion, pickPromotion } from '../promotion.js';
import { GROUPS, SECTIONS, section, children } from '../openingMap.js';
import { loadSectionIndex, sectionChapterIds } from '../sectionIndex.js';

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

  async function home() {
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
      h('option', { value: '' }, 'All repertoire chapters'),
      h('option', { value: 'color:white' }, 'All White chapters'),
      h('option', { value: 'color:black' }, 'All Black chapters'),
      h('optgroup', { label: 'Opening Map sections' }, ...sectionRows.map(({ s, depth }) => h('option', { value: `section:${s.id}` }, `${'  '.repeat(depth)}${s.name}`))),
      h('optgroup', { label: 'Chapters' },
      ...chapters.map((c) => h('option', { value: c.id }, c.name))));
    const trouble = troubleSpots(cards, 8);

    root.append(
      h('div', { class: 'card' },
        h('h2', {}, 'Spaced-repetition drill'),
        h('div', { class: 'goal' },
          h('div', { class: 'goal-text' }, h('b', {}, `${today} / ${goal}`), ' reviews today',
            streak ? h('span', { class: 'streak' }, ` · 🔥 ${streak} day${streak === 1 ? '' : 's'} in a row`) : ''),
          h('div', { class: 'progress' }, h('div', { style: { width: `${Math.min(100, (100 * today) / goal)}%` } }))),
        h('div', { class: 'stats' },
          stat(st.due, 'due now'), stat(st.fresh, 'new'), stat(st.learned, 'learned'), stat(st.total, 'total')),
        pick,
        h('div', { class: 'opts' },
          await opt('drillContext', 'Play out the moves leading to each position', true),
          await opt('drillFlow', 'Carry on along the line after a correct move', true)),
        h('div', { class: 'btnrow' },
          h('button', { class: 'btn accent', onclick: () => startSession(pick.value) }, st.due ? `Review ${st.due} due` : 'Start')),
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
    const info = h('div', { class: 'drill-info' });
    const controls = h('div', { class: 'btnrow' });
    root.append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', onclick: () => { for (const t of timers) clearTimeout(t); timers.clear(); cg && cg.destroy(); cg = null; home(); } }, '‹ Drill'), h('div', { class: 'spacer' }), h('span', { class: 'muted' }, title)),
      h('div', { class: 'study-grid' }, h('div', { class: 'board-col' }, h('div', { class: 'cg-wrap-outer' }, host)), h('div', { class: 'side-col' }, info, controls)),
    );
    if (cg) cg.destroy();
    cg = Chessground(host, { coordinates: true, animation: { duration: 200 }, movable: { free: false, showDests: true }, premovable: { enabled: false } });
    return { info, controls };
  }

  async function startSession(filter) {
    let opts = {};
    let label = '';
    if (filter.startsWith('color:')) opts.color = filter.slice(6);
    else if (filter.startsWith('section:')) {
      const id = filter.slice(8);
      opts.chapterIds = sectionChapterIds(await loadSectionIndex(), id);
      label = section(id)?.name || '';
      if (!opts.chapterIds.length) { toast(`No repertoire chapters in ${label} yet`); return; }
    } else if (filter) opts.chapterIds = [filter];
    const cards = await dueCards({ ...opts, limit: 40, includeNew: 10 });
    if (!cards.length) { toast('Nothing due here. Come back later, or pick another opening.'); return; }
    runSession(cards, `${label ? `${label} · ` : ''}${cards.length} positions`);
  }

  async function runSession(cards, title) {
    const showContext = await getSetting('drillContext', true);
    const flow = await getSetting('drillFlow', true);
    const queue = [...cards];
    const total = queue.length;
    let done = 0, right = 0, chained = 0;
    const { info, controls } = boardShell(title);

    const finish = async () => {
      const idx = await loadSectionIndex();
    // Sections that have drill positions, in map order.
    const sectionRows = mapRows().filter(({ s }) => idx.total(s.id).cards > 0);
    const log = await getSetting('reviewLog', {});
      clear(info).append(h('h2', {}, 'Session done'),
        h('p', {}, `${right} / ${done} right first time${chained ? `; ${chained} played on along their line` : ''}.`),
        h('p', { class: 'muted' }, `${reviewsToday(log)} reviews today · ${streakDays(log)}-day streak`));
      clear(controls).append(h('button', { class: 'btn accent', onclick: home }, 'Back'));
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

    const present = (card, continued) => {
      if (destroyed) return;
      const color = card.color;
      const moves = cardMoves(card);
      let wrongOnce = false;
      clear(info).append(
        h('div', { class: 'muted' }, `${done + 1} / ${total} · ${card.chapterName}${continued ? ' · continuing the line' : ''}`),
        h('div', { class: 'drill-line' }, lineText(card)),
        h('h3', {}, `${color === 'white' ? 'White' : 'Black'} to move: find your repertoire move`));
      clear(controls);

      const ask = () => {
        if (destroyed) return;
        clear(controls).append(h('button', { class: 'btn', onclick: () => reveal() }, 'Show answer'));
        cg.set({
          fen: card.fen, orientation: color, turnColor: color,
          lastMove: card.prevUci ? [card.prevUci.slice(0, 2), card.prevUci.slice(2, 4)] : undefined,
          drawable: { autoShapes: [] },
          movable: { color, dests: legalDests(card.fen), events: { after: onMove } },
        });
      };

      let revealed = false;
      const reveal = () => {
        // Show the answer once; the move can then be played on the board as usual.
        if (revealed) return;
        revealed = true;
        cg.set({ drawable: { autoShapes: moves.map((m) => ({ orig: m.uci.slice(0, 2), dest: m.uci.slice(2, 4), brush: 'green' })) } });
        wrongOnce = true;
        info.append(h('div', { class: 'answer' }, `Answer: ${moves.map((m) => m.san).join(' / ')} (play it on the board)`), card.comment ? h('div', { class: 'comment' }, card.comment) : '');
        const b = controls.querySelector('button');
        if (b) { b.disabled = true; b.textContent = 'Answer shown'; }
      };

      const onMove = async (from, to) => {
        const promotion = await promotionFor(card.fen, from, to);
        if (promotion === null) { resetBoard(card.fen, card.prevUci, color); return; }
        const mv = new Chess(card.fen).move({ from, to, promotion });
        const uci = mv.from + mv.to + (mv.promotion || '');
        if (!moves.some((m) => m.uci === uci)) {
          if (!wrongOnce) await putSrs(noteMistake(card, mv.san));
          Object.assign(card, noteMistake(card, mv.san));
          wrongOnce = true;
          info.append(h('div', { class: 'bad' }, `✗ ${mv.san} isn't your move here. Try again.`));
          later(() => resetBoard(card.fen, card.prevUci, color), 500);
          return;
        }
        if (!wrongOnce) right++;
        const others = moves.filter((m) => m.uci !== uci).map((m) => m.san);
        info.append(h('div', { class: 'ok' }, `✓ ${mv.san}${others.length ? ` (also in your repertoire: ${others.join(', ')})` : ''}`), card.comment ? h('div', { class: 'comment' }, card.comment) : '');
        cg.set({ movable: { color: undefined } });
        const choices = wrongOnce ? [['again', 'Again']] : [['hard', 'Hard'], ['good', 'Good'], ['easy', 'Easy']];
        clear(controls).append(...choices.map(([g, label]) => h('button', { class: `btn ${g === 'good' || g === 'again' ? 'accent' : ''}`, onclick: async () => {
          await grade(card, g);
          await setSetting('reviewLog', logReview(await getSetting('reviewLog', {})));
          done++;
          const next = flow ? nextInLine(queue, card, uci) : null;
          if (next) { queue.splice(queue.indexOf(next), 1); chained++; present(next, true); return; }
          if (!queue.length) return finish();
          present(queue.shift(), false);
        } }, label)));
      };

      // Play out the line to the position: the last few moves from scratch, or only the
      // opponent's reply when carrying on from the previous position.
      const fens = lineFens(card);
      const line = card.line || [];
      const from = continued ? Math.max(0, fens.length - 2) : showContext ? Math.max(0, fens.length - 1 - CONTEXT_PLIES) : fens.length - 1;
      cg.set({ orientation: color, fen: fens[from], lastMove: undefined, movable: { color: undefined }, drawable: { autoShapes: [] } });
      const step = (i) => {
        if (i >= fens.length - 1) { ask(); return; }
        const m = line[i];
        cg.move(m.uci.slice(0, 2), m.uci.slice(2, 4));
        cg.set({ fen: fens[i + 1], lastMove: [m.uci.slice(0, 2), m.uci.slice(2, 4)] });
        later(() => step(i + 1), 420);
      };
      later(() => step(from), continued ? 250 : 350);
    };

    present(queue.shift(), false);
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

  if (params.section) syncSrsFromChapters().then(() => startSession(`section:${params.section}`)).then(() => { if (!cg) home(); });
  else if (params.lessonChapter) lesson(params.lessonChapter);
  else home();

  return { destroy() { destroyed = true; for (const t of timers) clearTimeout(t); if (cg) cg.destroy(); } };
}

export { drillPositions, walkTree };
