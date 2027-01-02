// The game review screen, shared by your own games, master games and club games: board, eval
// graph, coach card that explains the current move, key moments, and where the game left your
// repertoire. Each source is first turned into one shape (myReviewGame, libraryReviewGame):
//   {pgn, tree, nodes, title, myColor, orientation, analysis, book, link, save?}
// myColor is null when you weren't playing: both sides are then reviewed as White and Black.
import { h, clear, toast } from './ui.js';
import { getSetting, getChapter, putChapter } from './db.js';
import { startReview, runningReview, findBookExit, gameNodes } from './chesscom.js';
import { repertoireIndex } from './repertoire.js';
import { parseGame, treeFromMoves, mainline, fenKey } from './pgn.js';
import { engine } from './engine.js';
import { StudyBoard } from './board.js';
import { reviewGame, keyMoments, winPercent, describeEval, sideName, SEVERITY_LABEL, SEVERITY_MARK } from './review.js';

export const moveNo = (ply) => `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? '.' : '…'}`;
const withRating = (name, rating) => (rating && rating !== '?' ? `${name} (${rating})` : name);

// The id of a synced game is its address, but it can come from a backup file: only link to a website.
const isWebLink = (x) => /^https:\/\//.test(x || '');

// A synced Chess.com or Lichess game.
export function myReviewGame(g, seen = null) {
  const nodes = gameNodes(g.pgn);
  const d = g.deviation || {};
  const untaught = d.type === 'me' && seen && !seen.has(fenKey(d.fen));
  const left = d.type === 'me' || d.type === 'opponent';
  return {
    record: g, myColor: g.myColor, orientation: g.myColor, analysis: g.analysis,
    nodes, tree: treeFromMoves(nodes.slice(1).map((n) => n.san)),
    title: `${withRating(g.white, g.whiteRating)} – ${withRating(g.black, g.blackRating)} · ${g.myResult}`,
    link: g.source === 'practice' || !isWebLink(g.id) ? null : { href: g.id, label: g.source === 'lichess' ? 'View on Lichess' : 'View on Chess.com' },
    book: left ? {
      ply: d.ply, cls: d.type === 'me' && !untaught ? 'hl-bad' : 'hl-warn',
      text: untaught ? `You haven’t learned this position yet. Your lines play ${d.expected.join(' / ')} here (${d.name}).` : d.type === 'me'
        ? `You left your repertoire here. Your book move: ${d.expected.join(' / ')} (${d.name}).`
        : `Your opponent left your prep here (it had ${d.expected.join(' / ')}). A good spot to extend your repertoire.`,
    } : null,
  };
}

// The game shown while you have none of your own (scripts/build-sample.mjs). Nothing of it is saved.
export async function sampleReviewGame() {
  const res = await fetch('data/sample-game.json');
  if (!res.ok) throw new Error(`Could not load the sample game (${res.status})`);
  const { pgn, analysis } = await res.json();
  const nodes = gameNodes(pgn);
  return {
    sample: true, record: { id: 'sample', pgn, myColor: 'white' }, myColor: 'white', orientation: 'white', analysis,
    nodes, tree: treeFromMoves(nodes.slice(1).map((n) => n.san)), title: 'Sample review: you are White', link: null, book: null,
  };
}

// Where a game between other people left your repertoire, in words.
export function describeBookExit(d) {
  if (!d) return null;
  const rep = `your ${d.color === 'white' ? 'White' : 'Black'} repertoire`;
  if (d.type === 'complete') return { ply: null, summary: `This game follows ${rep} to the end of its line.` };
  const mover = d.ply % 2 === 0 ? 'White' : 'Black';
  return {
    ply: d.ply, cls: 'hl-warn',
    text: `The game leaves ${rep} here: ${mover} played ${d.played}, your repertoire has ${d.expected.join(' / ')} (${d.name}).`,
  };
}

// A game from the library, master or club. Its notes and variations are kept.
export async function libraryReviewGame(ch) {
  const { headers, root } = parseGame(ch.pgn);
  const nodes = mainline(root);
  const idx = { white: await repertoireIndex('white'), black: await repertoireIndex('black') };
  const link = [headers.Site, headers.Link].find(isWebLink);
  const known = (x) => x && !/^[?.]+$/.test(x);
  return {
    record: { id: ch.id, pgn: ch.pgn, myColor: null }, myColor: null, orientation: 'white', analysis: ch.analysis || null,
    nodes, tree: root, headers,
    title: [`${withRating(headers.White || '?', headers.WhiteElo)} – ${withRating(headers.Black || '?', headers.BlackElo)}`,
      [headers.Event, headers.Date].filter(known).join(', '), headers.Result].filter(Boolean).join(' · '),
    link: link ? { href: link, label: 'View original game' } : null,
    book: describeBookExit(findBookExit(nodes, idx)),
    // Read the game again before saving: it may have been removed or refiled during the analysis.
    save: async ({ analysis }) => {
      const now = await getChapter(ch.id);
      if (now && now.pgn === ch.pgn) await putChapter({ ...now, analysis });
    },
  };
}

// Shows a review in `root`. `reopen(fen)` is called after an analysis to show its results.
export function openReview(root, game, { fen = null, navigate, onBack, reopen, menuEl = '' }) {
  const { nodes, tree, myColor, analysis: a, book } = game;
  let closed = false;
  let board = null;
  clear(root);
  const neutral = !myColor;
  const byPly = mainline(tree); // byPly[i] is position i; the move from it is byPly[i + 1]
  const plyOf = new Map(byPly.map((x, i) => [x, i]));
  const bookPly = book && book.ply !== null && byPly[book.ply + 1] ? book.ply : null;
  const review = a && a.evals ? reviewGame(nodes, a, myColor) : { moments: [] };
  const momentAt = new Map(review.moments.map((m) => [m.ply, m]));
  const keys = keyMoments(review.moments, bookPly, { neutral });
  const highlights = new Map();
  if (bookPly !== null) highlights.set(byPly[bookPly + 1].id, book.cls);
  for (const m of review.moments) {
    if (!m.mine && m.severity === 'inaccuracy') continue;
    highlights.set(byPly[m.ply + 1].id, `hl-${m.severity}${m.mine || neutral ? '' : ' hl-theirs'}`);
  }
  const goPly = (ply) => board.goto(byPly[Math.max(0, Math.min(byPly.length - 1, ply))]);

  const analyzeLabel = !a ? 'Analyze game' : a.version === 2 ? 'Re-analyze' : 'Re-analyze for explanations';
  const idle = () => { analyzeBtn.disabled = false; analyzeBtn.textContent = analyzeLabel; };
  const analyzeBtn = h('button', { class: `btn small ${a && a.version === 2 ? '' : 'accent'}`, onclick: async () => {
    analyzeBtn.disabled = true;
    try {
      await engine.start(await getSetting('engineKind', 'lite'), await getSetting('bridgeUrl', 'ws://localhost:8765'));
      const running = startReview(engine, game.record, { depth: await getSetting('gameDepth', 12), save: game.save });
      followReview(running);
      await running.done;
      toast('Analysis done');
    } catch (e) { toast(e.message); idle(); }
  } }, analyzeLabel);
  // Show an analysis's progress, then its result, for as long as this screen is open. If you
  // leave, it carries on and is saved with the game.
  function followReview(running) {
    const show = (p) => (analyzeBtn.textContent = `Analyzing ${Math.round(p * 100)}%`);
    analyzeBtn.disabled = true;
    show(running.progress);
    running.onProgress = show;
    running.done.then(() => {
      if (closed) return;
      let at = board.node; // stay at the move you had stepped to (or where your own line left the game)
      while (at.parent && !plyOf.has(at)) at = at.parent;
      reopen(at.fen);
    }, idle);
  }

  // Eval graph: White's winning chances over the game. Tap to jump to that move.
  function evalGraph(cur) {
    if (!a || !a.evals || a.evals.length < 2) return '';
    const W = 300; const H = 44; const N = a.evals.length - 1;
    const x = (i) => (i / N) * W;
    const y = (sc) => H - (winPercent(sc) / 100) * H;
    const pts = a.evals.map((sc, i) => `${x(i).toFixed(1)},${y(sc).toFixed(1)}`).join(' ');
    const dots = keys.filter((m) => !m.book && momentAt.get(m.ply)).map((m) => {
      const mm = momentAt.get(m.ply);
      return `<circle cx="${x(m.ply + 1).toFixed(1)}" cy="${y(a.evals[m.ply + 1] ?? 0).toFixed(1)}" r="3" class="dot ${mm.severity}"/>`;
    }).join('');
    const svg = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <polygon points="0,${H} ${pts} ${W},${H}" class="area"/>
      <line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" class="mid"/>
      <line x1="${x(cur)}" x2="${x(cur)}" y1="0" y2="${H}" class="cur"/>${dots}</svg>`;
    const el = h('div', { class: 'evalgraph', title: 'White\'s winning chances. Tap to jump to a move', html: svg });
    el.addEventListener('click', (e) => {
      const r = el.getBoundingClientRect();
      goPly(Math.round(((e.clientX - r.left) / r.width) * N));
    });
    return el;
  }

  const mover = (m) => (neutral || m.mine ? sideName(m.side, myColor) : 'Opponent');
  const evalText = (sc) => {
    if (!neutral) return `${describeEval(sc, myColor)} for you`;
    const side = sc < 0 ? 'black' : 'white';
    const text = describeEval(sc, side);
    return text === 'about equal' ? text : `${text} for ${sideName(side, null)}`;
  };

  function coach(node) {
    // On a side line the card stays with the game move it branches from.
    let at = node;
    while (at && !plyOf.has(at)) at = at.parent;
    const ply = plyOf.get(at) ?? 0;
    const moveFrom = ply - 1; // the move that led here
    const m = at === node ? momentAt.get(moveFrom) : null;
    const prevK = [...keys].reverse().find((k) => k.ply < moveFrom);
    const nextK = keys.find((k) => k.ply > moveFrom);
    const label = (k) => `${moveNo(k.ply)}${byPly[k.ply + 1].san}`;
    const body = [];
    if (m) {
      body.push(h('div', { class: 'coach-head' },
        h('span', { class: `sev ${m.severity}` }, `${SEVERITY_MARK[m.severity]} ${SEVERITY_LABEL[m.severity]}`),
        h('b', {}, m.san), h('span', { class: 'muted small' }, `${mover(m)} · ${describeEval(m.before, m.side)} → ${describeEval(m.after, m.side)}`)));
      body.push(h('p', { class: 'coach-text' }, m.text));
      if (m.better) body.push(h('p', { class: 'coach-better' }, m.better));
    }
    if (at === node && bookPly !== null && moveFrom === bookPly) body.push(h('p', { class: 'coach-book' }, book.text));
    if (!body.length) {
      const text = at !== node ? `Side line from ${ply ? `${moveNo(moveFrom)}${at.san}` : 'the start'}. Turn on the engine to check it.`
        : !a ? 'Analyze the game to see the key moments explained move by move.'
          : ply === 0 ? `${keys.length} key moment${keys.length === 1 ? '' : 's'} in this game.${keys.length ? ' Tap › to step through them.' : ''}`
            : `${moveNo(moveFrom)}${node.san}${a.evals[ply] !== undefined ? ` · ${evalText(a.evals[ply])}` : ''}`;
      body.push(h('p', { class: 'muted coach-text' }, text));
      if (ply === 0 && at === node && book && book.summary) body.push(h('p', { class: 'coach-book' }, book.summary));
    }
    const pos = keys.filter((k) => k.ply <= moveFrom).length;
    // Prev/next key moment sit on the card's first row so the card stays short on phones.
    const jump = (k, dir) => h('button', {
      class: `btn icon jump ${dir === 'next' ? 'accent' : ''}`, disabled: !k,
      title: k ? `${dir === 'next' ? 'Next' : 'Previous'} key moment: ${label(k)}` : '', 'aria-label': `${dir === 'next' ? 'Next' : 'Previous'} key moment`,
      onclick: () => goPly(k.ply + 1),
    }, dir === 'next' ? '›' : '‹');
    return h('div', { class: 'coach-card' },
      evalGraph(ply),
      h('div', { class: 'coach-row' },
        keys.length ? jump(prevK, 'prev') : '',
        h('div', { class: 'coach-body' }, ...body),
        keys.length ? h('div', { class: 'coach-next' }, jump(nextK, 'next'), h('span', { class: 'muted small' }, `${pos}/${keys.length}`)) : ''));
  }

  const momentList = keys.length ? h('div', { class: 'card compact' }, h('b', {}, 'Key moments'),
    ...keys.map((k) => {
      const m = momentAt.get(k.ply);
      return h('div', { class: 'flag', onclick: () => goPly(k.ply + 1) },
        h('span', { class: `sev ${m ? m.severity : 'book'}` }, m ? SEVERITY_MARK[m.severity] : ''), ' ',
        `${moveNo(k.ply)}${byPly[k.ply + 1].san}`, ' ',
        h('span', { class: 'muted' }, m ? `${mover(m)} · ${SEVERITY_LABEL[m.severity]}` : neutral ? 'Leaves your repertoire' : 'Left book'));
    })) : '';

  root.append(h('div', { class: 'toolbar game-bar' },
    h('button', { class: 'btn small', 'data-back': true, onclick: onBack, 'aria-label': 'Back to games' }, '‹'),
    h('div', { class: 'game-title', title: game.title }, game.title),
    game.sample ? '' : analyzeBtn, menuEl));
  const links = h('div', { class: 'btnrow' },
    h('button', { class: 'btn small', title: 'Take the moves up to this position to the free board, to explore and save into a chapter', onclick: () => navigate('study', { freePgn: board.linePgn() }) }, 'Open on free board'),
    !game.sample && myColor && a?.version === 2 && a.flags.some((f) => f.best) ? h('button', { class: 'btn small accent', onclick: () => navigate('mistakes', { game: game.record.id }) }, 'Practise my mistakes') : '',
    game.link ? h('a', { class: 'btn small', href: game.link.href, target: '_blank', rel: 'noopener' }, game.link.label) : '');
  const host = h('div');
  root.append(host);
  const start = (fen && byPly.find((x) => fenKey(x.fen) === fenKey(fen)))
    || (!neutral && !a && bookPly !== null ? byPly[bookPly + 1] : undefined);
  board = new StudyBoard(host, {
    root: tree, headers: game.headers, orientation: game.orientation, startNode: start, highlights,
    extra: h('div', {}, momentList, links), coach,
    onTransposition: (e, at) => navigate('study', { chapter: e.id, fen: at }),
  });
  if (runningReview(game.record.id)) followReview(runningReview(game.record.id));
  return { destroy() { closed = true; board.destroy(); } };
}
