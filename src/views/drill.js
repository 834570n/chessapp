// Drill tab: spaced-repetition over repertoire positions, plus "lesson" mode for one chapter
// (play through every line of a chapter, finding your side's moves).
import { Chessground } from 'chessground';
import { Chess } from 'chess.js';
import { h, clear, toast } from '../ui.js';
import { dueCards, grade, srsStats, legalDests, syncSrsFromChapters, drillPositions, cardMoves } from '../srs.js';
import { getChapter, allChapters } from '../db.js';
import { parseGame, walkTree } from '../pgn.js';
import { isPromotion, pickPromotion } from '../promotion.js';

export function drillView(root, params, navigate) {
  let cg = null;
  let destroyed = false;

  async function home() {
    clear(root);
    await syncSrsFromChapters();
    const st = await srsStats();
    const chapters = (await allChapters()).filter((c) => c.kind === 'repertoire');
    const pick = h('select', { class: 'select' },
      h('option', { value: '' }, 'All repertoire chapters'),
      h('option', { value: 'color:white' }, 'All White chapters'),
      h('option', { value: 'color:black' }, 'All Black chapters'),
      ...chapters.map((c) => h('option', { value: c.id }, c.name)));
    root.append(
      h('div', { class: 'card' },
        h('h2', {}, 'Spaced-repetition drill'),
        h('p', { class: 'muted' }, 'The app plays your opponent; you find your repertoire move. Positions you miss come back sooner.'),
        h('div', { class: 'stats' },
          stat(st.due, 'due now'), stat(st.fresh, 'new'), stat(st.learned, 'learned'), stat(st.total, 'total')),
        pick,
        h('div', { class: 'btnrow' },
          h('button', { class: 'btn accent', onclick: () => startSession(pick.value) }, st.due ? `Review ${st.due} due` : 'Start'),
        ),
      ),
      h('div', { class: 'card' },
        h('h2', {}, 'Lesson mode'),
        h('p', { class: 'muted' }, 'Play through every line of one chapter in order. Best for Plans chapters and new repertoire chapters.'),
        lessonPick(),
      ),
    );
  }

  // undefined: not a promotion; null: the player cancelled the piece choice.
  async function promotionFor(fen, from, to) {
    if (!isPromotion(fen, from, to)) return undefined;
    return pickPromotion(fen.split(' ')[1] === 'w' ? 'white' : 'black');
  }

  function resetBoard(fen, lastUci, color) {
    if (destroyed || !cg) return;
    cg.set({ fen, lastMove: lastUci ? [lastUci.slice(0, 2), lastUci.slice(2, 4)] : undefined, movable: { color, dests: legalDests(fen) } });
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
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', onclick: () => { cg && cg.destroy(); home(); } }, '‹ Drill'), h('div', { class: 'spacer' }), h('span', { class: 'muted' }, title)),
      h('div', { class: 'study-grid' }, h('div', { class: 'board-col' }, h('div', { class: 'cg-wrap-outer' }, host)), h('div', { class: 'side-col' }, info, controls)),
    );
    if (cg) cg.destroy();
    cg = Chessground(host, { coordinates: true, animation: { duration: 200 }, movable: { free: false, showDests: true }, premovable: { enabled: false } });
    return { info, controls };
  }

  async function startSession(filter) {
    let opts = {};
    if (filter.startsWith('color:')) opts.color = filter.slice(6);
    else if (filter) opts.chapterIds = [filter];
    const cards = await dueCards({ ...opts, limit: 40, includeNew: 10 });
    if (!cards.length) { toast('Nothing due. Come back later, or pick another chapter.'); return; }
    const { info, controls } = boardShell(`${cards.length} positions`);
    let i = 0, right = 0;
    const nextCard = () => {
      if (destroyed) return;
      if (i >= cards.length) { clear(info).append(h('h2', {}, 'Session done'), h('p', {}, `${right} / ${cards.length} correct.`)); clear(controls).append(h('button', { class: 'btn accent', onclick: home }, 'Back')); return; }
      const card = cards[i];
      let wrongOnce = false;
      const color = card.color;
      const moves = cardMoves(card);
      clear(info).append(h('div', { class: 'muted' }, `${i + 1} / ${cards.length} · ${card.chapterName}`),
        h('h3', {}, `${color === 'white' ? 'White' : 'Black'} to move: find your repertoire move`),
        card.prevSan ? h('div', { class: 'muted' }, `Opponent just played ${card.prevSan}`) : '');
      clear(controls).append(h('button', { class: 'btn', onclick: () => reveal() }, 'Show answer'));
      const reveal = () => {
        cg.set({ drawable: { autoShapes: moves.map((m) => ({ orig: m.uci.slice(0, 2), dest: m.uci.slice(2, 4), brush: 'green' })) } });
        wrongOnce = true;
        info.append(h('div', { class: 'answer' }, `Answer: ${moves.map((m) => m.san).join(' / ')}`), card.comment ? h('div', { class: 'comment' }, card.comment) : '');
      };
      cg.set({
        fen: card.fen, orientation: color, turnColor: color,
        lastMove: card.prevUci ? [card.prevUci.slice(0, 2), card.prevUci.slice(2, 4)] : undefined,
        drawable: { autoShapes: [] },
        movable: {
          color, dests: legalDests(card.fen),
          events: {
            after: async (from, to) => {
              const promotion = await promotionFor(card.fen, from, to);
              if (promotion === null) { resetBoard(card.fen, card.prevUci, color); return; }
              const ch = new Chess(card.fen);
              const mv = ch.move({ from, to, promotion });
              const uci = mv.from + mv.to + (mv.promotion || '');
              if (moves.some((m) => m.uci === uci)) {
                if (!wrongOnce) right++;
                const others = moves.filter((m) => m.uci !== uci).map((m) => m.san);
                info.append(h('div', { class: 'ok' }, `✓ ${mv.san}${others.length ? ` (also in your repertoire: ${others.join(', ')})` : ''}`), card.comment ? h('div', { class: 'comment' }, card.comment) : '');
                cg.set({ movable: { color: undefined } });
                clear(controls).append(
                  ...(wrongOnce ? [['again', 'Again']] : [['hard', 'Hard'], ['good', 'Good'], ['easy', 'Easy']]).map(([g, label]) =>
                    h('button', { class: `btn ${g === 'good' ? 'accent' : ''}`, onclick: async () => { await grade(card, g); i++; nextCard(); } }, label)));
              } else {
                wrongOnce = true;
                info.append(h('div', { class: 'bad' }, `✗ ${mv.san} isn't your move here. Try again.`));
                setTimeout(() => cg.set({ fen: card.fen, lastMove: card.prevUci ? [card.prevUci.slice(0, 2), card.prevUci.slice(2, 4)] : undefined, movable: { color, dests: legalDests(card.fen) } }), 500);
              }
            },
          },
        },
      });
    };
    nextCard();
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
                  setTimeout(() => cg.set({ fen: parentFen, lastMove: prev ? [prev.uci.slice(0, 2), prev.uci.slice(2, 4)] : undefined, movable: { color, dests: legalDests(parentFen) } }), 500);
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

  if (params.lessonChapter) lesson(params.lessonChapter);
  else home();

  return { destroy() { destroyed = true; if (cg) cg.destroy(); } };
}

export { drillPositions, walkTree };
