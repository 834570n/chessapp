// Visualization: today's set, or one exercise at a time (vision.js has the rules). The board is
// empty or covered while you work, and shows the position once you have answered.
import { Chessground } from 'chessground';
import { h, clear } from '../ui.js';
import { getSetting, setSetting } from '../db.js';
import { cardMoves, dayKey } from '../srs.js';
import { lineSteps, loadLines } from '../course.js';
import { loadSize, logPlan } from '../plan.js';
import { unit as unitById } from '../path.js';
import { nextStep } from '../nextStep.js';
import {
  EXERCISES, RACE_SECONDS, afterRound, askOrder, boardOf, changeVision, colourQuestions, dailySet, exercise, followQuestions, levelOf, levelText, loadVision,
  lookSeconds, memoryTask, milestones, nextSquare, noteSquare, pickLine, pieceName, piecesAt, pliesAt, reach, routeTask, solveRoute, spoken, visionDaily,
} from '../vision.js';
import { Run, celebrate, moveSound, pulse, scoreRing, sound } from '../feel.js';
import '../line.css';
import '../vision.css';

const FLASH_MS = 1000;
const EMPTY = '8/8/8/8/8/8/8/8';
const PIECES = { n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const capital = (s) => s[0].toUpperCase() + s.slice(1);

// params: {today: true} plays today's set; {onward: true} offers the next step of the day after it;
// {back} is the tab to return to.
export function visionView(root, params, navigate) {
  let destroyed = false;
  let working = false;
  let cg = null;
  let run = 0; // changes when a session ends, so whatever still waits in it stops
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };
  const wait = (ms) => new Promise((r) => { later(r, ms); });
  const quiet = () => { try { globalThis.speechSynthesis?.cancel(); } catch (e) { /* no voice here */ } };
  const stop = () => { run++; working = false; for (const t of timers) clearTimeout(t); timers.clear(); quiet(); cg?.destroy(); cg = null; };
  const leave = () => navigate(params.back || 'drill', params.backTo || {});

  // ---- The exercises and how far you are ----------------------------------------------------------

  async function home() {
    stop();
    const [state, log, daily, voice] = [await loadVision(), await getSetting('planLog', {}), await visionDaily(), await getSetting('visionVoice', false)];
    if (destroyed) return;
    const done = !!log[dayKey(Date.now())]?.vision;
    const row = (name, sub, level, go) => h('button', { class: 'row slim path-row', onclick: go },
      h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, name), h('span', { class: 'row-sub' }, sub), h('span', { class: 'row-sub vision-level' }, level)), h('span', { class: 'chev' }, '›'));
    const check = (label, on, key) => { const box = h('input', { type: 'checkbox', checked: on }); box.addEventListener('change', () => setSetting(key, box.checked)); return h('label', { class: 'small check' }, box, ` ${label}`); };
    const steps = milestones(state);
    const now = steps.find((s) => !s.done);
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: leave }, '‹ Back')),
      h('div', { class: 'card' }, h('h2', {}, 'Visualization'),
        h('p', {}, done ? 'Today’s set is done. More is optional.' : 'Three or four minutes a day, towards playing without seeing the board. It gets harder as you get better.'),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn accent big', onclick: () => today().catch(failed) }, done ? 'Once more' : 'Start')),
        check('Part of my training every day', daily, 'visionDaily'),
        'speechSynthesis' in globalThis ? check('Read the moves aloud, so I can close my eyes', voice, 'visionVoice') : ''),
      h('div', { class: 'card' }, h('h2', {}, 'One exercise'), ...EXERCISES.map((e) => row(e.name, e.about, levelText(state, e.id), () => single(e.id).catch(failed)))),
      h('div', { class: 'card' }, h('h2', {}, 'Blindfold game'),
        h('p', {}, 'Play one of your openings against the app without seeing the pieces. You can peek when you lose track.', state.blind.games ? ` ${count(state.blind.games, 'game')} so far, the best with ${count(state.blind.peeks, 'peek')}.` : ''),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn', onclick: () => navigate('play', { blind: true, back: 'vision' }) }, 'Play blindfold'))),
      h('div', { class: 'card' }, h('h2', {}, 'The way there'), ...steps.map((s, i) => h('div', { class: `plan-stage ${s === now ? 'now' : ''}` },
        h('span', { class: `lesson-num ${s.done ? 'done' : ''}`, 'aria-label': s.done ? 'Done' : '' }, s.done ? '✓' : String(i + 1)), h('div', { class: 'row-main' }, s.name)))));
    window.scrollTo(0, 0);
  }

  const today = async () => session(dailySet((await loadSize()).id), true);
  const single = async (id) => {
    const { best } = await loadVision();
    return session(Array.from({ length: exercise(id).rounds }, () => ({ id, side: best.white <= best.black ? 'white' : 'black' })), false);
  };

  // ---- A session ------------------------------------------------------------------------------------

  async function session(items, daily) {
    stop();
    const me = run;
    const [{ lines, state: path }, voice] = [await loadLines(), await getSetting('visionVoice', false)];
    const before = await loadVision();
    if (destroyed || me !== run) return;
    // The openings you are learning; `more` has all of them.
    const own = [...lines].filter(([id]) => path[id] && !path[id].paused).flatMap(([, l]) => l);
    const pool = own;
    const quit = () => (params.today ? leave() : home());
    working = true;

    const place = h('span', { class: 'muted play-title' });
    const prompt = h('b', { class: 'vision-ask', 'aria-live': 'polite' });
    const clock = h('span', { class: 'clock' });
    const host = h('div', { class: 'cg-board-host' });
    const cover = h('div', { class: 'vision-cover' });
    const flash = h('div', { class: 'vision-flash', 'aria-hidden': 'true', hidden: true });
    const outer = h('div', { class: 'cg-wrap-outer' }, host, flash, cover);
    const text = h('div', { class: 'line-text play-text', 'aria-live': 'polite' });
    const controls = h('div', { class: 'btnrow play-controls' });
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: () => { stop(); quit(); } }, '‹ Back'), h('div', { class: 'spacer' }), place),
      h('div', { class: 'study-grid play-screen line-screen challenge vision' },
        h('div', { class: 'board-col' }, h('div', { class: 'challenge-head' }, prompt, clock), outer), h('div', { class: 'side-col' }, text, controls)));
    window.scrollTo(0, 0);
    cg = Chessground(host, { fen: EMPTY, viewOnly: true, coordinates: false, animation: { enabled: false }, drawable: { enabled: false } });

    let side = 'white';
    let title = ''; // stands above the board while nothing is asked
    let onTap = null;
    host.addEventListener('pointerdown', (e) => {
      if (!onTap) return;
      e.preventDefault();
      const r = host.getBoundingClientRect();
      let x = Math.min(7, Math.max(0, Math.floor((8 * (e.clientX - r.left)) / r.width)));
      let y = Math.min(7, Math.max(0, 7 - Math.floor((8 * (e.clientY - r.top)) / r.height)));
      if (side === 'black') { x = 7 - x; y = 7 - y; }
      onTap('abcdefgh'[x] + (y + 1));
    });

    // What the rounds are played with. Nothing that waits for you goes on once the session is over:
    // its promise is simply never kept.
    const alive = () => !destroyed && me === run;
    const streak = new Run();
    const ui = {
      pool, more: [...lines.values()].flat(), voice, clock, alive, used: new Set(),
      board: (fen, from = side, shapes = []) => { side = from; cg.set({ fen, orientation: from, lastMove: undefined, drawable: { autoShapes: shapes } }); cover.hidden = true; outer.classList.toggle('waiting', false); },
      cover: (...body) => { clear(cover).append(...body); cover.hidden = false; },
      // What to look for. `show` puts it in the middle of the board first, where you are looking; you
      // can tap through it, and it is gone after a second. Above the board it stays.
      ask: (s, { show = false } = {}) => {
        prompt.textContent = s || title;
        prompt.classList.toggle('key', /^[a-h][1-8]$/.test(s));
        flash.hidden = true;
        if (!show) return;
        const now = h('b', {}, s);
        clear(flash).append(now);
        flash.classList.toggle('key', prompt.classList.contains('key'));
        flash.hidden = false;
        later(() => { if (now.isConnected) flash.hidden = true; }, FLASH_MS);
      },
      say: (...body) => { clear(text).append(...body); text.scrollTop = 0; },
      add: (...body) => { text.append(...body); text.scrollTop = text.scrollHeight; },
      tap: () => new Promise((resolve) => { outer.classList.add('waiting'); onTap = (sq) => { onTap = null; outer.classList.remove('waiting'); resolve(sq); }; }),
      noTap: () => { onTap = null; flash.hidden = true; outer.classList.remove('waiting'); },
      choose: (options, { accent = null } = {}) => new Promise((resolve) => {
        clear(controls);
        controls.classList.toggle('many', options.length > 3);
        controls.append(...options.map((o) => h('button', { class: `btn ${o === accent ? 'accent' : ''}`, onclick: () => resolve(o) }, capital(o))));
      }),
      buttons: () => { clear(controls); controls.classList.remove('many'); },
      right: (sq = null) => { sound('right', streak.right()); if (sq) pulse(host, sq, side, true); },
      wrong: (sq = null) => { streak.miss(); sound('wrong'); if (sq) pulse(host, sq, side, false); },
      badge: () => streak.badge(),
      wait: async (ms) => { await wait(ms); if (!alive()) await new Promise(() => {}); },
    };

    let state = before;
    const results = [];
    for (const [i, item] of items.entries()) {
      const e = exercise(item.id);
      title = e.name;
      place.textContent = items.length > 1 ? `${i + 1} of ${items.length}` : '';
      clock.textContent = '';
      ui.buttons();
      const level = levelOf(state, e.id).level;
      const clean = await ROUNDS[e.id](ui, { level, state, item, first: i === 0 || items[i - 1].id !== e.id });
      if (!alive()) return;
      clock.textContent = '';
      state = await changeVision((s) => afterRound(s, e.id, clean));
      if (!alive()) return;
      results.push({ id: e.id, clean, from: level, to: levelOf(state, e.id).level });
      if (results.at(-1).to > level) ui.add(h('p', { class: 'ok' }, h('b', {}, `Level up! Next: ${levelText(state, e.id).toLowerCase()}.`)));
      await ui.choose([i + 1 < items.length ? 'Next' : 'Finish'], { accent: i + 1 < items.length ? 'Next' : 'Finish' });
    }

    await logPlan(daily ? 'vision' : 'visionExtra');
    const step = daily && params.onward ? await nextStep() : null;
    if (!alive()) return;
    working = false;
    const good = results.filter((r) => r.clean).length;
    const all = good === results.length;
    sound(all ? 'perfect' : 'done');
    if (all) celebrate();
    place.textContent = '';
    ui.ask(daily ? 'Visualization' : '');
    const up = [...new Set(results.map((r) => r.id))].filter((id) => levelOf(state, id).level > levelOf(before, id).level);
    const faster = ['white', 'black'].filter((s) => state.best[s] > before.best[s]);
    const box = (n, label) => h('div', { class: 'stat' }, h('b', {}, String(n)), h('span', {}, label));
    ui.cover(h('div', { class: 'stats' }, box(Math.max(state.best.white, state.best.black), 'squares'), box(pliesAt(levelOf(state, 'follow').level) / 2, 'moves each'), box(piecesAt(levelOf(state, 'memory').level), 'pieces')));
    ui.say(h('div', { class: 'finish' }, scoreRing(good, results.length), h('div', {}, h('h2', {}, all ? 'All clear!' : 'Set done'), h('p', { class: 'muted' }, `${good} of ${count(results.length, 'round')} without a mistake`))),
      ...up.map((id) => h('p', {}, h('b', {}, `${exercise(id).name}: `), `up to ${levelText(state, id).toLowerCase()}.`)),
      ...faster.map((s) => h('p', {}, h('b', {}, 'New best: '), `${state.best[s]} squares as ${capital(s)}.`)),
      !up.length && !faster.length ? h('p', { class: 'muted' }, 'A few minutes every day do more than one long session.') : '');
    clear(controls).append(
      step ? h('button', { class: 'btn accent', onclick: () => navigate('today', { go: step.id }) }, `Next: ${step.name}`) : '',
      h('button', { class: `btn ${step ? '' : 'accent'}`, onclick: () => { stop(); quit(); } }, 'Done'),
      daily ? '' : h('button', { class: 'btn', onclick: () => session(items, false).catch(failed) }, 'Again'));
  }

  const failed = (e) => { if (!destroyed) { stop(); clear(root).append(h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: leave }, '‹ Back')), h('div', { class: 'empty' }, e.message)); } };
  (params.today ? today() : home()).catch(failed);
  return { busy: () => working, destroy() { destroyed = true; stop(); } };
}

// ---- The rounds ---------------------------------------------------------------------------------------
// Each plays one round and gives whether it was clean. `first`: the exercise has just begun.

const big = (s, sub = '') => [h('b', { class: 'vision-big' }, s), sub ? h('span', { class: 'vision-sub' }, sub) : ''];
const ring = (orig, brush = 'green') => ({ orig, brush });

async function squaresRound(ui, { state, item }) {
  const side = item.side || 'white';
  ui.board(EMPTY, side);
  ui.ask('Ready?');
  ui.say(h('p', {}, `You sit on ${capital(side)}’s side. Tap each square as fast as you can, for ${RACE_SECONDS} seconds.`), h('p', { class: 'muted' }, `Your best as ${capital(side)}: ${state.best[side]}. Where is a1 from here?`));
  await ui.choose(['Start'], { accent: 'Start' });
  ui.buttons();
  let { weak } = state;
  let score = 0; let misses = 0; let last = null;
  const end = performance.now() + RACE_SECONDS * 1000;
  let over = false;
  const tick = async () => { for (;;) { const ms = end - performance.now(); ui.clock.textContent = `${Math.max(0, Math.ceil(ms / 1000))} s`; if (ms <= 0) { over = true; return null; } await ui.wait(100); } };
  const time = tick();
  while (!over) {
    const sq = nextSquare(weak, side, last);
    const from = performance.now();
    let clean = true;
    ui.ask(sq, { show: true });
    ui.say(h('p', { class: 'muted' }, count(score, 'square'), ui.badge()));
    for (;;) {
      const tapped = await Promise.race([ui.tap(), time]);
      if (over || !tapped) break;
      if (tapped === sq) { score++; ui.right(sq); break; }
      clean = false;
      misses++;
      ui.wrong(tapped);
      ui.ask(sq, { show: true });
      ui.say(h('p', { class: 'bad' }, `That was ${tapped}. Find ${sq}.`));
    }
    if (over) break;
    weak = noteSquare(weak, side, sq, clean && performance.now() - from < 2500);
    last = sq;
  }
  ui.noTap();
  const isBest = score > state.best[side];
  await changeVision((s) => ({ ...s, weak, best: { ...s.best, [side]: Math.max(score, s.best[side]) } }));
  ui.ask(`${count(score, 'square')}`);
  ui.say(h('p', {}, h('b', {}, isBest ? 'New best! ' : ''), misses ? `${count(misses, 'wrong tap')}. The squares you missed come up more often.` : 'Not one wrong tap.'));
  return misses <= 2 && score > 0;
}

async function coloursRound(ui, { level, state }) {
  ui.ask('');
  ui.cover(...big('a1', 'is dark'));
  ui.say(h('p', {}, level > 1 ? 'Squares and diagonals, with no board to look at. See them in your head and answer.' : 'Is the square light or dark? See the board in your head and answer.'));
  await ui.choose(['Start'], { accent: 'Start' });
  let right = 0; let ms = 0;
  const questions = colourQuestions(level);
  for (const q of questions) {
    ui.cover(...big(q.ask, q.text));
    const from = performance.now();
    const answer = await ui.choose(q.options);
    ms += performance.now() - from;
    if (answer === q.answer) { right++; ui.right(); ui.say(h('p', { class: 'ok' }, '✓', ui.badge())); await ui.wait(120); } else {
      ui.wrong();
      ui.say(h('p', { class: 'bad' }, q.answer === 'Yes' || q.answer === 'No' ? `${q.ask}: ${q.answer.toLowerCase()}.` : `${q.ask} is ${q.answer.toLowerCase()}.`));
      await ui.wait(1100);
    }
  }
  const average = ms / questions.length;
  if (right >= 9 && level === 1) await changeVision((s) => ({ ...s, colourMs: s.colourMs ? Math.min(s.colourMs, average) : average }));
  ui.cover(...big(`${right} of 10`, `${(average / 1000).toFixed(1)} seconds each`));
  ui.say(h('p', {}, right < 9 ? 'Take your time first. Speed comes by itself.' : average < 3000 ? 'You see the colours, you don’t count them any more.' : 'All in hand. Next: answer within three seconds, without counting from a1.'));
  return right >= 9 && average < 3000;
}

async function followRound(ui, { level, first }) {
  const task = pickLine(ui.pool, pliesAt(level), { used: ui.used, more: ui.more });
  if (!task) throw new Error('Add an opening to your repertoire first.');
  const { line, sans, next } = task;
  const steps = lineSteps(line).slice(0, sans.length + 1);
  const { fen } = steps.at(-1);
  const start = async () => {
    ui.ask('');
    ui.cover(...big('Start', 'See the starting position in your head'));
    ui.say(h('p', {}, first ? `You will read ${count(sans.length, 'move')}. Move the pieces in your head, then answer questions about the position.` : `${count(sans.length, 'move')} this time.`), first ? h('p', { class: 'muted' }, 'Say what each move does: what it attacks, and which square it leaves.') : '');
    await ui.choose(['First move'], { accent: 'First move' });
    for (let i = 1; i < steps.length; i++) {
      const s = steps[i];
      const white = steps[i - 1].fen.split(' ')[1] === 'w';
      ui.cover(...big(s.san, `${white ? 'White' : 'Black'}, move ${s.number.replace(/\.+$/, '')}`));
      ui.say(h('p', { class: 'muted' }, `${i} of ${sans.length}`));
      if (ui.voice) speak(s.san); else moveSound(s.san);
      const last = i === steps.length - 1 ? 'I have it' : 'Next move';
      if (await ui.choose(['From the start', last], { accent: last }) === 'From the start') return false;
    }
    return true;
  };
  while (!await start()) { /* from the start again */ }

  let clean = true;
  // A right answer goes on by itself; after a wrong one you decide when.
  const onward = (good) => (good ? ui.wait(1000) : ui.choose(['Go on'], { accent: 'Go on' }));
  for (const q of followQuestions(sans, { n: 2 })) {
    let good;
    ui.board(EMPTY, line.side);
    ui.ask(q.text);
    ui.buttons();
    if (q.kind === 'where') {
      ui.say(h('p', { class: 'muted' }, 'Tap its square on the empty board.'));
      const sq = await ui.tap();
      good = sq === q.square;
      if (good) ui.right(sq); else { clean = false; ui.wrong(sq); }
      ui.board(EMPTY, line.side, [ring(q.square)]);
      ui.say(good ? h('p', { class: 'ok' }, `✓ ${q.square}`, ui.badge()) : h('p', { class: 'bad' }, `It is on ${q.square}, not ${sq}.`));
    } else {
      ui.say(h('p', { class: 'muted' }, 'Answer from the picture in your head.'));
      good = await ui.choose(q.options) === q.answer;
      if (good) ui.right(); else { clean = false; ui.wrong(); }
      const truth = q.kind === 'what' ? `${capital(q.answer)} on ${q.square}` : q.answer === 'Yes' ? `Yes, ${q.square} can be taken` : `No, nothing can take on ${q.square}`;
      ui.board(EMPTY, line.side, [ring(q.square)]);
      ui.say(h('p', { class: good ? 'ok' : 'bad' }, `${good ? '✓ ' : ''}${truth}.`, good ? ui.badge() : ''));
    }
    ui.buttons();
    await onward(good);
  }
  // A line you have learned: your next move, played without seeing the board.
  if (next) {
    const answers = cardMoves(next.card);
    ui.board(EMPTY, line.side);
    ui.ask('What do you play now?');
    ui.buttons();
    ui.say(h('p', { class: 'muted' }, 'You know this position. Tap where the piece stands, then where it goes.'));
    const from = await ui.tap();
    ui.board(EMPTY, line.side, [ring(from, 'blue')]);
    const to = await ui.tap();
    const good = answers.find((m) => m.uci.slice(0, 4) === from + to);
    if (good) ui.right(to); else { clean = false; ui.wrong(to); }
    const m = good || answers[0];
    ui.board(fen, line.side, [{ orig: m.uci.slice(0, 2), dest: m.uci.slice(2, 4), brush: 'green' }]);
    ui.say(h('p', { class: good ? 'ok' : 'bad' }, good ? `✓ ${m.san}` : `You tapped ${from} to ${to}. Your move is ${m.san}.`));
  } else { ui.board(fen, line.side); ui.say(); }
  ui.ask(clean ? 'You saw it all' : 'This is the position');
  ui.add(h('p', {}, h('b', {}, `${unitById(line.unit).name}: `), line.name), h('p', { class: 'muted' }, sans.map((s, i) => (i % 2 ? s : `${i / 2 + 1}.${s}`)).join(' ')));
  return clean;
}

async function memoryRound(ui, { level, first }) {
  const task = memoryTask(ui.pool.length ? ui.pool : ui.more, piecesAt(level));
  const { pieces, side } = task;
  const seconds = lookSeconds(pieces.length);
  ui.board(EMPTY, side);
  ui.ask(`${count(pieces.length, 'piece')}`);
  ui.say(h('p', {}, first ? `You have ${seconds} seconds to look. Then put each piece back.` : `${seconds} seconds.`), first ? h('p', { class: 'muted' }, 'Look for groups: what guards what, and which pawns form a chain.') : '');
  await ui.choose(['Show it'], { accent: 'Show it' });
  ui.board(boardOf(pieces), side);
  let ready = false;
  const early = ui.choose(['I have it']).then(() => { ready = true; });
  const end = performance.now() + seconds * 1000;
  while (!ready && performance.now() < end) { ui.clock.textContent = `${Math.ceil((end - performance.now()) / 1000)} s`; await Promise.race([early, ui.wait(100)]); }
  ui.clock.textContent = '';
  ui.buttons();
  const left = askOrder(pieces);
  const placed = [];
  const missed = [];
  while (left.length) {
    const p = left[0];
    const same = left.filter((x) => x.type === p.type && x.color === p.color);
    ui.board(boardOf(placed), side, missed.map((m) => ring(m, 'red')));
    ui.ask(`${capital(pieceName(p))}${same.length > 1 ? ` (${same.length} left)` : ''}`);
    if (!placed.length) ui.say(h('p', { class: 'muted' }, 'Tap the square it stood on.'));
    const sq = await ui.tap();
    const hit = same.find((x) => x.square === sq);
    const it = hit || same[0];
    if (hit) { ui.right(sq); ui.say(h('p', { class: 'ok' }, `✓ ${sq}`, ui.badge())); } else { ui.wrong(sq); missed.push(it.square); ui.say(h('p', { class: 'bad' }, `Not ${sq}. It stood on ${it.square}.`)); }
    left.splice(left.indexOf(it), 1);
    placed.push(it);
  }
  ui.board(boardOf(pieces), side, missed.map((m) => ring(m, 'red')));
  ui.ask(`${pieces.length - missed.length} of ${pieces.length}`);
  ui.say(h('p', {}, missed.length ? 'The circles mark the ones you missed. Look once more before you go on.' : 'Every piece in its place.'));
  return !missed.length;
}

async function routesRound(ui, { level, first }) {
  const task = routeTask(level);
  const { piece, from, to, moves, guard, closed } = task;
  const name = PIECES[piece];
  ui.board(EMPTY, 'white');
  ui.ask(`${capital(name)} ${from} to ${to}`, { show: true });
  const rule = h('p', {}, `${count(moves, 'move')}. Tap every square it lands on, the last one too.`, guard ? h('b', {}, ` Black has a ${PIECES[guard.type]} on ${guard.square}: never land where it can take you.`) : '');
  const note = h('p', { class: 'muted' }, first ? `The ${name} starts on ${from}. You see the board from White’s side.` : '');
  ui.say(rule, note);
  ui.buttons();
  let clean = true;
  let way = [];
  const tell = (s, cls) => { note.className = cls; note.textContent = s; };
  while (way.at(-1) !== to) {
    const here = way.at(-1) || from;
    const sq = await ui.tap();
    const bad = !reach(piece, here).includes(sq) ? `A ${name} on ${here} does not reach ${sq}.` : closed.has(sq) ? (sq === guard.square ? `The ${PIECES[guard.type]} stands on ${sq}. Go around it.` : `The ${PIECES[guard.type]} on ${guard.square} covers ${sq}.`) : null;
    if (bad) { clean = false; ui.wrong(sq); tell(`${bad} You are on ${here}.`, 'bad'); continue; }
    way.push(sq);
    if (sq !== to && way.length >= moves) { clean = false; ui.wrong(sq); way = []; tell(`That is ${count(moves, 'move')} and not yet ${to}. Again from ${from}.`, 'bad'); continue; }
    ui.right(sq);
    tell([from, ...way].join(' → '), 'ok');
  }
  const path = clean ? way : solveRoute(task);
  const stops = [from, ...path];
  ui.board(boardOf([{ type: piece, color: 'w', square: to }, ...(guard ? [{ ...guard, color: 'b' }] : [])]), 'white', path.map((sq, i) => ({ orig: stops[i], dest: sq, brush: 'green' })));
  ui.ask(clean ? 'That is the way' : 'One way to go');
  ui.say(h('p', { class: clean ? 'ok' : '' }, stops.join(' → ')));
  return clean;
}

const ROUNDS = { squares: squaresRound, colours: coloursRound, follow: followRound, memory: memoryRound, routes: routesRound };

function speak(san) {
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(spoken(san));
    u.lang = 'en-US';
    u.rate = 0.9;
    speechSynthesis.speak(u);
  } catch (e) { /* the move is on the screen as well */ }
}
