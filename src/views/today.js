// Today tab: one small session, the openings you are learning, and what comes next.
import { Chessground } from 'chessground';
import { h, clear, toast } from '../ui.js';
import { syncSrsFromChapters, reviewsToday, streakDays } from '../srs.js';
import { getSetting } from '../db.js';
import { treeFromMoves, mainline } from '../pgn.js';
import { PATH, STAGES, loadPath, updatePath, pathCards, todaySession, stageProgress, nextUnit, unit as unitById } from '../path.js';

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
  return h('div', { class: 'plan-card' }, host, h('div', {}, h('h3', {}, `The plan: ${u.name}`), h('p', {}, u.plan.text)));
}

export function todayView(root, params, navigate) {
  let destroyed = false;

  async function load() {
    await syncSrsFromChapters();
    const path = await loadPath();
    return { ...path, session: todaySession(pathCards(path.units, path.state, { order: path.order }), path.units), log: await getSetting('reviewLog', {}) };
  }

  const start = (session) => navigate('drill', { cards: session.cards, title: 'Today', plan: session.idea, back: 'today' });

  async function begin(id) {
    await updatePath(id, { paused: false });
    toast(`Started: ${unitById(id).name}`);
    show();
  }

  function heroCard({ session, state, units, log }) {
    const doneToday = reviewsToday(log);
    const streak = streakDays(log);
    const next = nextUnit(state);
    const parts = [
      session.reviews ? count(session.reviews, 'review') : '',
      session.fresh ? count(session.fresh, 'new move') : '',
      session.idea ? '1 plan' : '',
    ].filter(Boolean);
    const opening = session.idea && unitById(session.idea);
    const box = h('div', { class: 'card today-card' },
      h('h2', {}, session.cards.length ? (doneToday ? 'Another short session' : 'Your session for today') : 'All done for now'),
      doneToday ? h('p', { class: 'ok' }, `✓ ${count(doneToday, 'position')} practised today${streak > 1 ? `, ${streak} days in a row` : ''}. More is optional.`) : streak ? h('p', { class: 'streak' }, `${count(streak, 'day')} in a row. Practise today to keep it going.`) : '');
    if (session.cards.length) {
      box.append(
        h('p', { class: 'today-parts' }, parts.join(' · ')),
        opening ? h('p', { class: 'muted' }, `${session.fresh ? 'New moves from' : 'Mostly'}: ${opening.name}. ${opening.when}.`) : '',
        h('button', { class: `btn accent big`, onclick: () => start(session) }, 'Start'));
    } else {
      box.append(h('p', {}, 'Nothing is due, and you have seen every new move you unlocked.'));
    }
    if (!session.fresh) {
      // Out of new moves: the next opening comes before more of the same one.
      const deeper = [...units].find(([id, e]) => {
        const s = state[id];
        return s && !s.paused && s.stage < 3 && stageProgress(e).slice(s.stage).some((x) => x.seen < x.total);
      });
      box.append(h('div', { class: 'today-next' },
        h('p', {}, next ? `Ready for something new? Next on your path: ${next.name}. ${next.when}.` : 'You have started every opening on the path.'),
        h('div', { class: 'btnrow' },
          next ? h('button', { class: 'btn', onclick: () => begin(next.id) }, `Start ${next.name}`) : '',
          deeper ? h('button', { class: 'btn', onclick: async () => { await updatePath(deeper[0], { stage: state[deeper[0]].stage + 1 }); show(); } }, `Go deeper: ${unitById(deeper[0]).name}`) : '')));
    }
    return box;
  }

  function stageLine(entry, s) {
    const p = stageProgress(entry);
    const i = (s?.stage || 1) - 1;
    return { text: `Stage ${i + 1}, ${STAGES[i].toLowerCase()}: ${p[i].seen} of ${p[i].total} moves`, ...p[i] };
  }

  const row = (u, entry, s) => {
    const line = stageLine(entry, s);
    return h('button', { class: `row slim path-row ${s?.paused ? 'paused' : ''}`, onclick: () => showOpening(u.id) },
      sideDot(u),
      h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, u.name), h('span', { class: 'row-sub' }, s ? (s.paused ? 'Paused' : line.text) : u.when), s && !s.paused ? bar(line.seen, line.total) : ''),
      h('span', { class: 'chev' }, '›'));
  };

  async function show() {
    const data = await load();
    if (destroyed) return;
    const { units, state } = data;
    const usable = PATH.filter((u) => units.get(u.id).cards.length);
    const started = usable.filter((u) => state[u.id]);
    const ahead = usable.filter((u) => !state[u.id]);
    clear(root).append(
      heroCard(data),
      h('div', { class: 'card' }, h('h2', {}, 'Openings you are learning'),
        ...started.map((u) => row(u, units.get(u.id), state[u.id]))),
      ahead.length ? h('div', { class: 'card' }, h('h2', {}, 'Later on your path'),
        h('p', { class: 'muted small' }, 'These stay out of your sessions until you start them. You can start any of them now.'),
        ...ahead.map((u) => row(u, units.get(u.id), null))) : '');
  }

  // One opening on the path: its plan, stages, and pausing.
  async function showOpening(id) {
    const { units, state, order } = await load();
    if (destroyed) return;
    const u = unitById(id);
    const entry = units.get(id);
    const s = state[id];
    const progress = stageProgress(entry);
    const again = () => showOpening(id);
    const change = async (c) => { await updatePath(id, c); again(); };
    // Practise this opening alone: its due positions, then its new ones.
    const own = pathCards(new Map([[id, entry]]), { [id]: { stage: s?.stage || 1, paused: false } }, { order });
    const cards = [...own.due.slice(0, 10), ...own.fresh.slice(0, 5).map((f) => f.card)];
    const learn = async () => {
      if (!s || s.paused) await updatePath(id, { paused: false });
      navigate('drill', { cards, title: u.name, plan: id, back: 'today' });
    };
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', onclick: show }, '‹ Today')),
      h('div', { class: 'section-head' }, h('h2', {}, sideDot(u), ` ${u.name}`), h('div', { class: 'muted' }, `${u.when}.`),
        h('div', { class: 'btnrow' },
          cards.length ? h('button', { class: 'btn accent', onclick: learn }, s && !s.paused ? 'Practise now' : s ? 'Resume and practise' : 'Start learning') : '',
          u.guide ? h('button', { class: 'btn', onclick: () => navigate('study', { guide: u.guide, back: 'today' }) }, 'Read the guide') : '',
          s ? h('button', { class: 'btn', onclick: () => change({ paused: !s.paused }) }, s.paused ? 'Resume' : 'Pause') : ''),
        s?.paused ? h('p', { class: 'muted small' }, 'Paused: no new moves and no reviews. Your progress is kept.') : ''),
      h('div', { class: 'card' }, planCard(u)),
      h('div', { class: 'card' }, h('h2', {}, 'Stages'),
        ...STAGES.map((name, i) => {
          const p = progress[i];
          if (!p.total) return '';
          const open = !!s && s.stage > i;
          const isNext = s && s.stage === i;
          return h('div', { class: `stage-row ${open ? '' : 'locked'}` },
            h('div', { class: 'cp-head' }, h('b', {}, `${i + 1}. ${name}`), h('span', { class: 'muted small' }, `${p.seen} of ${p.total}`)),
            open ? bar(p.seen, p.total) : h('p', { class: 'muted small' }, 'Not in your sessions yet.'),
            isNext ? h('button', { class: 'btn small', onclick: () => change({ stage: i + 1 }) }, 'Add this stage') : '',
            open && i > 0 && s.stage === i + 1 ? h('button', { class: 'btn small', onclick: () => change({ stage: i }) }, 'Leave this stage out') : '');
        })));
    window.scrollTo(0, 0);
  }

  if (params.opening) showOpening(params.opening); else show();
  return { destroy() { destroyed = true; } };
}
