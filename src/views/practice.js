// Practice games against the app: pick an opening and a level, then play. While the opening
// lasts, the coach says when you leave your lines; after that it warns about big mistakes.
import { withoutPlans } from '../spoilers.js';
import { Chess } from 'chess.js';
import { playBoard } from '../playBoard.js';
import { leavesAt, moveName, positionAt, taken, withTry } from '../gameTools.js';
import { ownPiece } from '../themes/index.js';
import { ICONS } from '../icons.js';
import { h, clear, wholeLines } from '../ui.js';
import { getSetting, setSetting, allChapters, putGame } from '../db.js';
import { legalDests, syncSrsFromChapters } from '../srs.js';
import { fenKey, treeFromMoves, mainline } from '../pgn.js';
import { repertoireIndex } from '../repertoire.js';
import { findDeviation } from '../chesscom.js';
import { engine } from '../engine.js';
import { explainWrongMove, winPercent } from '../review.js';
import { closePromotion, isPromotion, pickPromotion } from '../promotion.js';
import { loadGuides } from '../guides.js';
import { guideNotes } from '../guideDrills.js';
import { loadMoveNotes, noteFor } from '../course.js';
import { richText } from '../glossary.js';
import { celebrate, moveSound, sound } from '../feel.js';
import { PATH, unit as unitById, loadPath } from '../path.js';
import { saveBlindGame } from '../vision.js';
import '../vision.css';
import { STEP, TOP, ladderMove, loadLadder, nextRung, nextSide, saveLadderResult } from '../ladder.js';
import { logPlan } from '../plan.js';
import { rewardNote } from './rewardNote.js';
import { LEVELS, level as levelById, opponentBook, opponentMove, gameEnd, practiceRecord } from '../practice.js';

const BIG_DROP = 15; // lost winning chances, in percent, that make the coach speak up
const COACH_DEPTH = 11;
const OWNER = 'practice';
const squares = (uci) => [uci.slice(0, 2), uci.slice(2, 4)];

// During a game you can look back through the moves and try out others on the same board (`tool`). Neither asks
// the engine for anything, so a ladder result stays your own, and the game goes on underneath.
//
// A game on the ladder ({ladder: rating, side}) is played here too, without the coach, hints or taking back.
// params: {ladder: {elo, side, blind}} starts one; {opening} preselects one; {blind: true} preselects a blindfold game; {resume: true} carries on the saved game.
export function practiceView(root, params, navigate) {
  let board = null;
  let destroyed = false;
  let turnId = 0; // changes whenever the position does, so late engine answers are ignored
  let ladderGame = false;
  let starting = null; // one engine start at a time
  let goMove = null; // (from, to) steps through the moves of the game on the board, for the arrow keys
  const timers = new Set();
  const wait = (ms) => new Promise((r) => { const t = setTimeout(() => { timers.delete(t); r(); }, ms); timers.add(t); });

  async function setup() {
    await syncSrsFromChapters();
    const { units, state } = await loadPath();
    const saved = await getSetting('practiceGame', null);
    let chosen = params.opening || await getSetting('practiceOpening', null);
    const usable = PATH.filter((u) => units.get(u.id).chapterIds.length);
    if (!usable.some((u) => u.id === chosen)) chosen = usable.find((u) => state[u.id])?.id || usable[0]?.id;
    const lvId = await getSetting('practiceLevel', 'even');
    if (destroyed) return;
    if (!usable.length) { clear(root).append(h('div', { class: 'empty' }, 'Add an opening to your repertoire first.')); return; }
    const option = (u) => h('option', { value: u.id, selected: u.id === chosen }, `${u.name} (you play ${u.side === 'white' ? 'White' : 'Black'})`);
    const sel = h('select', { class: 'select', 'aria-label': 'Opening' },
      h('optgroup', { label: 'Openings you are learning' }, ...usable.filter((u) => state[u.id]).map(option)),
      h('optgroup', { label: 'Others' }, ...usable.filter((u) => !state[u.id]).map(option)));
    let lv = levelById(lvId).id;
    const levels = h('div', { class: 'levels', role: 'radiogroup', 'aria-label': 'Level' }, ...LEVELS.map((l) => h('button', {
      class: `btn option ${l.id === lv ? 'chosen' : ''}`, role: 'radio', 'aria-checked': String(l.id === lv),
      onclick: (e) => {
        lv = l.id;
        for (const b of levels.children) { const on = b === e.currentTarget; b.classList.toggle('chosen', on); b.setAttribute('aria-checked', String(on)); }
      },
    }, h('b', {}, l.name), h('span', { class: 'muted small' }, l.note))));
    const warn = h('input', { type: 'checkbox', checked: await getSetting('practiceWarn', true) });
    const blind = h('input', { type: 'checkbox', checked: !!params.blind });
    if (destroyed) return;
    const begin = async () => {
      await setSetting('practiceOpening', sel.value);
      await setSetting('practiceLevel', lv);
      await setSetting('practiceWarn', warn.checked);
      play({ opening: sel.value, level: lv, sans: [], blind: blind.checked, peeks: 0 });
    };
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: () => navigate(params.back || 'today') }, params.back ? '‹ Back' : '‹ Today')),
      saved?.sans?.length && !saved.ladder && unitById(saved.opening) ? h('div', { class: 'card' }, h('h2', {}, 'Unfinished game'),
        h('p', { class: 'muted' }, `${unitById(saved.opening).name}, move ${Math.floor(saved.sans.length / 2) + 1}.`),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn accent', onclick: () => play(saved) }, 'Continue'))) : '',
      h('div', { class: 'card' }, h('h2', {}, 'Play a practice game'),
        h('p', { class: 'muted' }, 'The app plays into your opening, sometimes with moves you have not studied. Then you play the game out.'),
        h('label', { class: 'field' }, 'Opening', sel),
        h('div', { class: 'field' }, 'Opponent', levels),
        h('label', { class: 'small check' }, warn, ' Warn me about big mistakes'),
        h('label', { class: 'small check' }, blind, ' Blindfold: hide the pieces'),
        h('button', { class: 'btn accent big', onclick: begin }, 'Play')));
    window.scrollTo(0, 0);
  }

  async function play(game) {
    ladderGame = !!game.ladder;
    const rung = game.ladder || null;
    const u = rung ? null : unitById(game.opening);
    const lv = rung ? null : levelById(game.level);
    const me = rung ? game.side : u.side;
    const title = rung ? `Ladder · ${rung}` : `${u.name} · ${lv.name}`;
    const sans = [...game.sans];
    const warn = !rung && await getSetting('practiceWarn', true);
    const { units } = await loadPath();
    const ids = new Set((rung ? PATH.filter((x) => x.side === me) : [u]).flatMap((x) => units.get(x.id).chapterIds));
    const chapters = (await allChapters()).filter((c) => ids.has(c.id));
    const book = opponentBook(chapters, me);
    const mine = await repertoireIndex(me);
    // Why your moves are played: the guides first, then the lines, which explain every move.
    const [notes, inLines] = rung ? [new Map(), new Map()] : await Promise.all([loadGuides().then((g) => guideNotes(g, { side: me, first: u.guide || null })).catch(() => new Map()), loadMoveNotes()]);
    if (destroyed) return;

    const chess = new Chess();
    for (const s of sans) chess.move(s);
    let left = false; // the game has left your lines, and the coach has said so
    let over = false;
    let peeks = game.peeks || 0; // how often you looked in a blindfold game
    const hidden = () => !!game.blind && !over;
    let before = null; // the engine's view of the position you are thinking about
    const host = h('div', { class: 'cg-board-host' });
    const coach = h('div', { class: 'practice-coach play-text', 'aria-live': 'polite' });
    const moves = h('div');
    const movesBox = h('div', { class: 'tree practice-moves' }, moves);
    const controls = h('div', { class: 'btnrow play-controls practice-controls' });
    // While you look back or try moves, these stand in for the coach and the buttons of the game.
    let tool = null; // {kind: 'look' | 'try', line, at: how many of its moves are on the board, from, news}
    let live = { shapes: [], wait: false }; // how the game itself was last drawn
    let finished = null; // the record of the game, once it is over
    const aside = h('div', { class: 'practice-aside play-text hidden', 'aria-live': 'polite' });
    const asideControls = h('div', { class: 'btnrow play-controls hidden' });
    const strip = h('div', { class: 'taken' });
    const stepBtn = (label, icon, by) => h('button', { class: 'btn icon', title: label, 'aria-label': label, onclick: () => go(shown() + by), html: icon });
    const prevBtn = stepBtn('Previous move', ICONS.prev, -1);
    const nextBtn = stepBtn('Next move', ICONS.next, 1);
    const leave = h('button', { class: 'btn small', 'data-back': true, onclick: () => { stopThinking(); out(); } }, '‹ Back');
    // Back leaves these first, and is another button so that the phone's Back counts it as a screen (back.js).
    const leaveTool = h('button', { class: 'btn small', 'data-back': true, onclick: () => closeTool() }, '‹ Game');
    clear(root).append(
      h('div', { class: 'toolbar' }, leave, h('div', { class: 'spacer' }), h('span', { class: 'muted small' }, title)),
      h('div', { class: 'study-grid play-screen' }, h('div', { class: 'board-col' }, h('div', { class: `cg-wrap-outer ${game.blind ? 'blind' : ''}` }, host)), h('div', { class: 'side-col' }, strip, coach, aside, controls, asideControls, h('div', { class: 'moves-row' }, prevBtn, movesBox, nextBtn))));
    const fitMoves = wholeLines(movesBox, moves, [coach, aside, coach.parentElement], () => moves.querySelector('.mv.cur'));
    window.scrollTo(0, 0);
    board?.destroy();
    board = playBoard(host, { orientation: me, showDests: !game.blind, highlight: { check: !game.blind }, events: { select: onSelect } });

    const say = (...body) => clear(coach).append(h('div', { class: 'comment' }, ...body));
    const myTurn = () => (chess.turn() === 'w' ? 'white' : 'black') === me;
    const save = () => setSetting('practiceGame', sans.length && !over ? { ...(rung ? { ladder: rung, side: me, next: game.next } : { opening: u.id, level: lv.id }), sans: [...sans], blind: !!game.blind, peeks } : null);
    const analyse = async (fen, opts) => {
      starting ||= (async () => engine.start(await getSetting('engineKind', 'lite'), await getSetting('bridgeUrl', 'ws://localhost:8765')))();
      try { await starting; } finally { starting = null; }
      return engine.analyse(fen, { ...opts, owner: OWNER });
    };
    // Your book moves here, or null once the position is not in your repertoire.
    const bookMoves = () => { if (rung) return null; const e = mine.get(fenKey(chess.fen())); return e && !e.leaf && e.moves.size ? e.moves : null; };

    // On the opponent's turn you can pre-move (`wait`), unless the coach is asking about your last move.
    // Tells what became of a pre-move, as board.show does.
    function draw(shapes = [], { wait = false } = {}) {
      if (!board) return null; // you went back meanwhile
      live = { shapes, wait };
      if (tool) { drawTool(); return null; } // the board is yours for now; the game goes on without it
      const mine = myTurn() && !over;
      const planned = board.show(position(chess, shapes), { side: me, onMove: mine ? onMove : null, wait: wait && !mine && !over });
      drawMoves();
      return planned;
    }

    function position(at, shapes = []) {
      const turn = at.turn() === 'w' ? 'white' : 'black';
      const last = at.history({ verbose: true }).at(-1);
      return { fen: at.fen(), turnColor: turn, check: at.inCheck() ? turn : false, lastMove: last && !hidden() ? [last.from, last.to] : undefined, drawable: { autoShapes: shapes } };
    }

    // ---- Looking back and trying moves ----
    const shown = () => (tool ? tool.at : sans.length);

    // The list of moves, the arrows beside it and the pieces taken, for the position on the board.
    function drawMoves(at = chess) {
      const line = tool ? tool.line : sans;
      const tries = tool ? leavesAt(line, sans) : line.length;
      const move = (san, i) => (hidden() ? san : h('span', { class: `mv ${i + 1 === shown() ? 'cur' : ''} ${i >= tries ? 'try' : ''}`, role: 'button', onclick: () => go(i + 1) }, san));
      clear(moves);
      for (let i = 0; i < line.length; i += 2) moves.append(h('span', { class: 'pair' }, h('span', { class: 'num muted' }, `${i / 2 + 1}. `), move(line[i], i), line[i + 1] ? ' ' : '', line[i + 1] ? move(line[i + 1], i + 1) : ''), ' ');
      if (!line.length) moves.append(h('span', { class: 'muted' }, 'No moves yet.'));
      for (const b of [prevBtn, nextBtn]) b.classList.toggle('hidden', hidden());
      prevBtn.disabled = !shown();
      nextBtn.disabled = !tool || shown() >= line.length;
      fitMoves();
      // Blindfold, what was taken is yours to remember.
      strip.classList.toggle('hidden', hidden());
      if (hidden()) return;
      const t = taken(at);
      const lead = me === 'white' ? t.lead : -t.lead;
      const group = (side, name, ahead) => h('div', { class: 'taken-side', role: 'img', 'aria-label': `${name} took: ${t[side].join(', ') || 'nothing'}${ahead > 0 ? `, ahead by ${ahead}` : ''}` },
        h('span', { class: 'muted small' }, name),
        t[side].length ? h('span', { class: 'taken-men' }, ...t[side].map((role, i, all) => h('i', { class: role === all[i - 1] ? 'same' : '', style: { backgroundImage: ownPiece(role, side === 'white' ? 'black' : 'white') } }))) : '',
        ahead > 0 ? h('b', { class: 'small' }, `+${ahead}`) : '');
      const other = me === 'white' ? 'black' : 'white';
      clear(strip).append(...(t.white.length || t.black.length || lead ? [group(me, 'You', lead), group(other, rung ? String(rung) : 'App', -lead)] : [h('span', { class: 'muted small' }, 'No pieces taken yet')]));
    }

    function showTool(next) {
      board.cancelMove(); // also drops a pre-move: it belongs to the game
      tool = next;
      for (const el of [coach, controls]) el.classList.add('hidden');
      for (const el of [aside, asideControls]) el.classList.remove('hidden');
      if (leave.isConnected) leave.replaceWith(leaveTool);
      const at = positionAt(tool.line, tool.at);
      const trying = tool.kind === 'try';
      board.show(position(at), { side: at.turn() === 'w' ? 'white' : 'black', onMove: trying ? onTry : null });
      drawTool(at);
    }

    function drawTool(at = positionAt(tool.line, tool.at)) {
      drawMoves(at);
      const end = gameEnd(at);
      const back = h('button', { class: 'btn accent', onclick: () => closeTool() }, over ? 'Back to result' : 'Back to game');
      const news = tool.news ? h('p', {}, h('b', {}, tool.news)) : '';
      if (tool.kind === 'try') {
        clear(aside).append(h('div', { class: 'comment' }, h('p', {}, h('b', {}, 'Analysis board. '), end ? `This ends the game: ${end.reason}.` : 'Try moves for both sides. Your game does not change.'), news));
        clear(asideControls).append(h('button', { class: 'btn', disabled: tool.line.join() === tool.start.join() && tool.at === tool.from, onclick: () => showTool({ ...tool, line: tool.start, at: tool.from }) }, 'Start over'), back);
        return;
      }
      clear(aside).append(h('div', { class: 'comment' }, h('p', {}, h('b', {}, 'Looking back. '), tool.at ? `After ${moveName(tool.line, tool.at)}.` : 'The start of the game.'), news));
      clear(asideControls).append(over ? h('button', { class: 'btn', disabled: !finished, onclick: () => navigate('games', { game: finished.id }) }, 'Review game') : h('button', { class: 'btn', onclick: analyze }, 'Analyze'), back);
    }

    function closeTool() {
      if (!tool || !board) return;
      tool = null;
      closePromotion();
      board.cancelMove();
      for (const el of [aside, asideControls]) clear(el).classList.add('hidden');
      for (const el of [coach, controls]) el.classList.remove('hidden');
      leaveTool.replaceWith(leave);
      draw(live.shapes, live);
    }

    // Shows the position after `n` moves. The end of the game itself is the game again.
    function go(n) {
      if (hidden() || !board || n < 0 || n === shown()) return;
      if (tool?.kind === 'try') { if (n <= tool.line.length) showTool({ ...tool, at: n }); return; }
      if (n >= sans.length) closeTool(); else showTool({ kind: 'look', news: '', ...tool, line: sans, at: n });
    }

    function analyze() {
      const start = [...sans];
      showTool({ kind: 'try', line: start, start, at: shown(), from: shown(), news: tool?.news || '' });
    }

    async function onTry(from, to) {
      const t = tool;
      const at = positionAt(t.line, t.at);
      const promotion = isPromotion(at.fen(), from, to) ? await pickPromotion(at.turn() === 'w' ? 'white' : 'black') : undefined;
      if (destroyed || tool !== t) return;
      if (promotion === null) { showTool(t); return; }
      const { san } = at.move({ from, to, promotion });
      moveSound(san);
      showTool({ ...t, ...withTry(t.line, t.at, san) });
    }

    // Something happened in the game while you were away from it.
    function tell(news) { if (tool) { tool.news = news; drawTool(); } }

    goMove = (where) => go(where === 'start' ? 0 : where === 'end' ? (tool?.line || sans).length : shown() + where);

    function buttons() {
      clear(controls);
      if (over) return;
      controls.append(
        game.blind ? h('button', { class: 'btn', onclick: peek }, 'Peek') : rung ? '' : h('button', { class: 'btn', onclick: hint }, 'Hint'),
        rung ? '' : h('button', { class: 'btn', disabled: sans.length < (me === 'white' ? 2 : 3), onclick: takeBack }, 'Take back'),
        game.blind ? '' : h('button', { class: 'btn', onclick: analyze }, 'Analyze'),
        h('button', { class: 'btn', onclick: () => { if (sans.length < 2) { setSetting('practiceGame', null); stopThinking(); out(); } else finish({ result: me === 'white' ? '0-1' : '1-0', reason: 'you resigned' }); } }, sans.length < 2 ? 'Cancel' : 'Resign'));
    }

    // Two seconds with the pieces in view.
    async function peek() {
      const box = host.parentElement;
      if (!box.classList.contains('blind')) return;
      peeks++;
      box.classList.remove('blind');
      save();
      await wait(2000);
      if (!over) box.classList.add('blind');
    }

    // In a blindfold game nothing on the board says why a tap does nothing, so the coach does.
    let picked = null;
    function onSelect(sq) {
      if (!hidden()) return;
      const own = chess.get(sq)?.color === me[0];
      const from = picked;
      picked = own ? sq : null;
      if (own || !myTurn()) return;
      if (!from) say(`None of your pieces is on ${sq}.`);
      else if (!legalDests(chess.fen()).get(from)?.includes(sq)) say(`${from} to ${sq} is not a legal move.`);
    }

    function push(uci) {
      const mv = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      sans.push(mv.san);
      moveSound(mv.san);
      turnId++;
      return mv;
    }
    function undoOne() { chess.undo(); sans.pop(); turnId++; }

    // Your side is to move: start looking at the position, so a mistake can be explained.
    function think() {
      before = null;
      if (!warn || bookMoves()) return;
      const fen = chess.fen();
      const job = analyse(fen, { depth: COACH_DEPTH }).then((l) => l[0] || null, () => null);
      before = { fen, job };
    }

    function announceExit(lastSan) {
      if (rung || left || bookMoves()) return '';
      left = true;
      // Either the opponent played something new, or your line simply ended.
      return lastSan
        ? h('p', {}, h('b', {}, `${lastSan} is not in your lines. `), 'First ask what it threatens. Then take the centre, bring out a piece or castle.')
        : h('div', {}, h('b', {}, 'That is the end of your line. The plan in this opening: '), ...richText(u.plan.text));
    }

    async function opponent(intro = null) {
      const id = turnId;
      const ply = sans.length;
      draw([], { wait: true });
      buttons();
      try {
        const [m] = await Promise.all([rung ? ladderMove({ chess, elo: rung, book, analyse }).then((uci) => ({ uci })) : opponentMove({ fen: chess.fen(), ply, book, lv, analyse }), new Promise((r) => { board.pause(r, 450); })]);
        if (destroyed || id !== turnId || over) return;
        const mv = push(m.uci);
        await save();
        if (destroyed || id + 1 !== turnId) return;
        const end = gameEnd(chess);
        if (end) { finish(end); return; }
        const planned = draw();
        tell(`${me === 'white' ? 'Black' : 'White'} has played ${mv.san}.`);
        buttons();
        think();
        const exit = announceExit(m.strayed ? mv.san : '');
        say(h('p', {}, `${me === 'white' ? 'Black' : 'White'} played ${mv.san}. ${planned === 'dropped' ? 'That rules out the move you had ready. ' : ''}Your move.`), exit || (left ? '' : intro) || '');
      } catch (e) {
        if (destroyed || id !== turnId) return;
        say(`The engine could not answer (${e.message}).`);
        tell('Your opponent is stuck. Go back to the game.');
        clear(controls).append(h('button', { class: 'btn accent', onclick: () => opponent() }, 'Try again'));
      }
    }

    async function onMove(from, to) {
      const fen = chess.fen();
      const promotion = isPromotion(fen, from, to) ? await pickPromotion(me) : undefined;
      if (destroyed || over) return;
      if (promotion === null) { draw(); return; }
      const known = bookMoves();
      const looked = before;
      const mv = push(from + to + (promotion || ''));
      const id = turnId;
      const uci = from + to + (promotion || '');
      await save();
      if (destroyed || id !== turnId) return;
      const end = gameEnd(chess);
      if (end) { finish(end); return; }
      if (known) {
        if (known.has(uci)) {
          const note = withoutPlans(notes.get(fenKey(chess.fen()))?.text || noteFor(inLines, me, fen, uci), { fen: chess.fen(), side: me, played: sans });
          say(h('p', {}, h('span', { class: 'ok' }, `✓ ${mv.san} `), ...richText(note || 'That is your line.')));
          opponent(note ? h('p', { class: 'muted' }, `Your ${mv.san}: `, ...richText(note)) : null);
          return;
        }
        // Say so at once, and add what is wrong with the move when the engine has looked.
        const why = h('p', { class: 'muted' }, `Checking ${mv.san}…`);
        question(`${mv.san} is not in your lines. Your opening plays ${[...known.values()].join(' or ')} here.`, () => { left = true; opponent(); }, why);
        const text = await whyNot(fen, chess.fen(), { san: mv.san, uci });
        if (destroyed || id !== turnId || !why.isConnected) return;
        if (text) { why.className = ''; clear(why).append(...richText(text)); } else why.remove();
        return;
      }
      if (!warn || !looked || looked.fen !== fen) { opponent(); return; }
      draw([], { wait: true }); // if the coach stops you, that also drops a pre-move
      clear(controls);
      say(h('span', { class: 'muted' }, 'Thinking…'));
      const [b, after] = await Promise.all([looked.job, analyse(chess.fen(), { depth: COACH_DEPTH }).then((l) => l[0] || null, () => null)]);
      if (destroyed || id !== turnId) return;
      const drop = b && after ? (me === 'white' ? 1 : -1) * (winPercent(b.score) - winPercent(after.score)) : 0;
      const text = drop >= BIG_DROP ? explainWrongMove(fen, { san: mv.san, uci }, b, after) : null;
      if (text) question(text, () => opponent()); else opponent();
    }

    // Why a move that left your lines is or isn't a problem. Null if the engine can't say.
    async function whyNot(fen, after, played) {
      try {
        const [b] = await analyse(fen, { depth: COACH_DEPTH });
        const [a] = b ? await analyse(after, { depth: COACH_DEPTH }) : [];
        return a ? explainWrongMove(fen, played, b, a) : null;
      } catch (e) { return null; }
    }

    // The coach has something to say about your last move: take it back, or play on.
    function question(text, playOn, more = '') {
      draw();
      tell('The coach has something to say about your move.');
      say(h('p', {}, h('b', { class: 'bad' }, 'Wait. '), ...richText(text)), more);
      clear(controls).append(
        h('button', { class: 'btn accent', onclick: () => { engine.stop(OWNER); undoOne(); save(); draw(); buttons(); think(); say('Try another move.'); } }, 'Take it back'),
        h('button', { class: 'btn', onclick: () => { engine.stop(OWNER); playOn(); } }, 'Play on anyway'));
    }

    function takeBack() {
      engine.stop(OWNER);
      if (!myTurn()) undoOne(); // the opponent was still thinking
      else { undoOne(); undoOne(); }
      left = false;
      save();
      draw(); buttons(); think();
      say('Your move.');
    }

    async function hint() {
      if (!myTurn()) return;
      const known = bookMoves();
      if (known) {
        draw([...known.keys()].map((m) => ({ orig: squares(m)[0], dest: squares(m)[1], brush: 'green' })));
        say(`Your line plays ${[...known.values()].join(' or ')}.`);
        return;
      }
      const id = turnId;
      say(h('span', { class: 'muted' }, 'Looking…'));
      const [best] = await analyse(chess.fen(), { depth: 13 }).catch(() => []);
      if (destroyed || id !== turnId || over) return;
      if (!best?.pv) { say('No hint for this position.'); return; }
      const [orig, dest] = squares(best.pv[0]);
      draw([{ orig, dest, brush: 'blue' }]);
      say(`A good move here is ${best.san[0]}.`);
    }

    async function finish({ result, reason }) {
      if (over) return;
      over = true;
      turnId++;
      engine.stop(OWNER);
      const record = practiceRecord({ sans, myColor: me, result, opening: rung ? 'Ladder' : u.name, levelName: lv?.name, ladder: rung });
      const nodes = mainline(treeFromMoves(sans));
      const dev = findDeviation(nodes, me, mine) || { type: 'none' };
      await putGame({ ...record, deviation: dev, plies: nodes.length - 1, ...(rung && game.blind ? { blind: true, peeks } : {}) });
      if (rung) {
        await saveLadderResult(rung, record.score);
        if (sans.length >= 20) await logPlan('ladder'); // a game given up at once is not one played
        if (record.score === 1) await logPlan('won');
      }
      await setSetting('practiceGame', null);
      if (game.blind && reason !== 'you resigned') await saveBlindGame({ moves: Math.floor(sans.length / 2), peeks });
      if (destroyed) return;
      finished = record;
      host.parentElement.classList.remove('blind');
      closeTool();
      draw();
      const how = record.score === 1 ? 'You won' : record.score ? 'Draw' : 'You lost';
      // How the opening went: how far you followed your lines, and who left them.
      const at = dev.ply === undefined ? 0 : Math.floor(dev.ply / 2) + 1;
      const opening = dev.type === 'me' ? `You left your lines on move ${at} with ${dev.played}. Your opening plays ${dev.expected.join(' or ')}.`
        : dev.type === 'opponent' ? `You knew every move until your opponent left your lines on move ${at} with ${dev.played}.`
          : dev.type === 'complete' ? `You followed your line to its end, on move ${at}.` : '';
      say(h('h3', {}, `${how}: ${reason}`, rewardNote({ short: true })), rung ? ladderText(record.score) : '', h('p', {}, game.blind ? `Blindfold, with ${peeks} ${peeks === 1 ? 'peek' : 'peeks'}. ` : '', opening));
      if (rung && record.score === 1) { celebrate(); sound('perfect'); }
      if (rung) { ladderButtons(record); return; }
      clear(controls).append(
        h('button', { class: 'btn accent', onclick: () => navigate('games', { game: record.id }) }, 'Review game'),
        h('button', { class: 'btn', onclick: () => play({ opening: u.id, level: lv.id, sans: [], blind: game.blind, peeks: 0 }) }, 'Play again'),
        h('button', { class: 'btn', onclick: () => navigate('today') }, 'Today'));
    }

    const ladderText = (score) => h('p', {}, score !== 1 ? `${rung} stays your opponent until you win.` : rung >= TOP ? 'That was the top of the ladder.' : beatenNow() ? `You beat ${rung}. The next opponent is ${rung + STEP}.` : `You beat ${rung} again.`);
    const beatenNow = () => rung === game.next;
    async function ladderButtons(record) {
      const ladder = await loadLadder();
      if (destroyed) return;
      const elo = record.score === 1 ? nextRung(ladder) : rung;
      clear(controls).append(
        h('button', { class: 'btn accent', onclick: () => play({ ladder: elo, next: nextRung(ladder), side: nextSide(ladder), sans: [], blind: game.blind, peeks: 0 }) }, `Play ${elo}`),
        h('button', { class: 'btn', onclick: () => navigate('games', { game: record.id }) }, 'Review'),
        h('button', { class: 'btn', onclick: () => navigate('ladder') }, 'Ladder'));
    }

    // A resumed game: whether it had already left your lines.
    if (sans.length) { const d = findDeviation(mainline(treeFromMoves(sans)), me, mine); left = !!d && d.type !== 'complete' && d.ply !== undefined; }
    draw();
    buttons();
    if (gameEnd(chess)) { finish(gameEnd(chess)); return; }
    if (myTurn()) { think(); say(sans.length ? 'Your move.' : rung ? `You are White against ${rung}. No hints and no taking back here.` : `You are White. ${u.when}. Start with your first move.`); } else { if (!sans.length) say(rung ? `You are Black against ${rung}. No hints and no taking back here.` : `You are Black. ${u.when}.`); opponent(); }
  }

  // Back from a game: to the page it was started from.
  const out = () => (ladderGame ? navigate('ladder') : setup());

  // The arrow keys, as on the other boards.
  const STEPS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 'start', ArrowDown: 'end' };
  function onKey(e) {
    if (!board || !goMove || !(e.key in STEPS) || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('.promo-overlay')) return;
    goMove(STEPS[e.key]);
    e.preventDefault();
  }
  window.addEventListener('keydown', onKey);

  function stopThinking() {
    turnId++;
    goMove = null;
    engine.stop(OWNER);
    board?.destroy();
    board = null;
  }

  if (params.ladder) play({ sans: [], peeks: 0, side: params.ladder.side, blind: params.ladder.blind, ladder: params.ladder.elo, next: params.ladder.next });
  else if (params.resume) getSetting('practiceGame', null).then((g) => (g && (g.ladder || unitById(g.opening)) ? play(g) : setup())); else setup();
  return { busy: () => !!board, destroy() { destroyed = true; window.removeEventListener('keydown', onKey); stopThinking(); for (const t of timers) clearTimeout(t); } };
}
