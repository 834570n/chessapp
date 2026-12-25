// My Games tab: Chess.com sync, per-game deviation + engine review, and the "where I go wrong" report.
import { h, clear, toast, fmtDate } from '../ui.js';
import { allGames, getGame, getSetting, setSetting } from '../db.js';
import { syncLichess } from '../lichess.js';
import { syncChessCom, analyzeDeviations, startReview, runningReview, deviationReport, gameNodes } from '../chesscom.js';
import { treeFromMoves, fenKey } from '../pgn.js';
import { makeDueNow } from '../srs.js';
import { engine } from '../engine.js';
import { StudyBoard } from '../board.js';
import { invalidateLocalExplorer } from '../explorer.js';

export function gamesView(root, params, navigate) {
  let board = null;
  let tab = params.tab || 'games';
  let closed = false; // another tab is on screen: leave the page alone

  async function home() {
    if (closed) return;
    if (board) { board.destroy(); board = null; }
    clear(root);
    const user = await getSetting('chesscomUser', '');
    const userInput = h('input', { class: 'input', placeholder: 'Chess.com username', value: user, autocapitalize: 'off', autocorrect: 'off' });
    const liInput = h('input', { class: 'input', placeholder: 'Lichess username (optional)', value: await getSetting('lichessUser', ''), autocapitalize: 'off', autocorrect: 'off' });
    const status = h('span', { class: 'muted' });
    const syncBtn = h('button', { class: 'btn accent', onclick: async () => {
      const u = userInput.value.trim();
      const li = liInput.value.trim();
      if (!u && !li) return toast('Enter your Chess.com or Lichess username');
      await setSetting('chesscomUser', u);
      if (li !== await getSetting('lichessUser', '')) { await setSetting('lichessUser', li); await setSetting('lichessSince', 0); }
      if (!navigator.onLine) return toast('Sync needs a connection; your saved games still work offline');
      syncBtn.disabled = true;
      try {
        const months = await getSetting('syncMonths', 6);
        let n = 0;
        if (u) n += await syncChessCom(u, { months, onProgress: (m) => (status.textContent = m) });
        if (li) n += await syncLichess(li, { token: await getSetting('lichessToken', ''), onProgress: (m) => (status.textContent = m) });
        status.textContent = 'Comparing with your repertoire…';
        await analyzeDeviations();
        invalidateLocalExplorer('mine');
        await setSetting('lastSync', Date.now());
        toast(`Synced: ${n} new game(s)`);
        if (!board) home(); // not if you opened a game meanwhile
      } catch (e) {
        status.textContent = '';
        toast(e.message, 5000);
      } finally { syncBtn.disabled = false; }
    } }, 'Sync games');
    const last = await getSetting('lastSync', 0);
    if (closed) return;
    root.append(
      h('div', { class: 'card compact' }, h('div', { class: 'syncrow' }, userInput, liInput, syncBtn), h('div', { class: 'muted small' }, last ? `Last sync ${fmtDate(last)}. ` : '', status)),
      h('div', { class: 'chips' },
        h('button', { class: `chip ${tab === 'games' ? 'active' : ''}`, onclick: () => { tab = 'games'; home(); } }, 'Games'),
        h('button', { class: `chip ${tab === 'report' ? 'active' : ''}`, onclick: () => { tab = 'report'; home(); } }, 'Where I go wrong')),
    );
    const games = await allGames();
    if (closed) return;
    if (!games.length) { root.append(h('div', { class: 'empty' }, 'No games yet. Enter your Chess.com and/or Lichess username and tap Sync games (needs a connection once).')); return; }
    if (tab === 'report') return report(games);
    const list = h('div', { class: 'list' });
    for (const g of games.slice(0, 300)) {
      const d = g.deviation || {};
      const badge = d.type === 'me' ? h('span', { class: 'badge bad' }, `You left book: ${moveNo(d.ply)}${d.played}`)
        : d.type === 'opponent' ? h('span', { class: 'badge warn' }, `Opponent left book: ${moveNo(d.ply)}${d.played}`)
          : d.type === 'complete' ? h('span', { class: 'badge ok' }, 'Followed prep to the end')
            : h('span', { class: 'badge' }, 'Outside repertoire');
      const flags = g.analysis ? g.analysis.flags.filter((f) => f.severity === 'blunder').length : null;
      list.append(h('div', { class: 'row', onclick: () => openGame(g.id) },
        h('div', { class: 'row-main' },
          h('div', { class: 'row-title' }, `${resultIcon(g.score)} ${g.white} – ${g.black}`),
          h('div', { class: 'row-sub' }, `${g.myColor} · ${g.timeClass} · ${fmtDate(g.endTime)}${g.eco ? ` · ${g.eco.replace(/-/g, ' ').slice(0, 40)}` : ''}`),
          h('div', {}, badge, flags !== null ? h('span', { class: `badge ${flags ? 'bad' : 'ok'}` }, `${flags} blunder(s)`) : '')),
        h('span', { class: 'chev' }, '›')));
    }
    root.append(list);
  }

  function moveNo(ply) { const n = Math.floor(ply / 2) + 1; return ply % 2 === 0 ? `${n}.` : `${n}…`; }
  function resultIcon(s) { return s === 1 ? '🟢' : s === 0.5 ? '⚪' : '🔴'; }

  function report(games) {
    const r = deviationReport(games);
    const section = (title, items, kind) => {
      const box = h('div', { class: 'card' }, h('h2', {}, title));
      if (!items.length) box.append(h('p', { class: 'muted' }, 'Nothing here yet.'));
      for (const it of items.slice(0, 25)) {
        const played = [...it.played.entries()].sort((a, b) => b[1] - a[1]).map(([m, c]) => `${m}${c > 1 ? ` ×${c}` : ''}`).join(', ');
        box.append(h('div', { class: 'row' },
          h('div', { class: 'row-main' },
            h('div', { class: 'row-title' }, `${it.count} game(s) · ${it.name}`),
            h('div', { class: 'row-sub' }, kind === 'me' ? `You played ${played}; your repertoire says ${it.expected.join(' / ')}` : `Opponents played ${played}; your prep has ${it.expected.join(' / ')}`),
            h('div', { class: 'row-sub' }, `Score ${it.score}/${it.count}`)),
          h('div', { class: 'col-btns' },
            h('button', { class: 'btn small', onclick: () => navigate('study', { chapter: it.chapterId, fen: it.fen }) }, 'Study'),
            kind === 'me' ? h('button', { class: 'btn small accent', onclick: async () => { const ok = await makeDueNow(it.key); toast(ok ? 'Added to today’s drill' : 'Position not in drill set'); } }, 'Drill now') : '')));
      }
      return box;
    };
    root.append(
      section('Positions where you left your repertoire', r.mine, 'me'),
      section('Positions where your prep ran out (opponent deviated)', r.theirs, 'theirs'),
      h('p', { class: 'muted small' }, `${r.outOf.complete} game(s) followed your prep to its end; ${r.outOf.none} never entered your repertoire. Tap Study on a prep-ran-out position, find a reply with SF19, then Save line to chapter to extend your repertoire.`),
    );
  }

  async function openGame(id, fen = null) {
    const g = await getGame(id);
    if (closed) return;
    if (board) board.destroy();
    clear(root);
    const nodes = gameNodes(g.pgn);
    const tree = treeFromMoves(nodes.slice(1).map((n) => n.san));
    // map plies to tree nodes
    const byPly = [tree];
    let n = tree;
    while (n.children.length) { n = n.children[0]; byPly.push(n); }
    const highlights = new Map();
    const d = g.deviation || {};
    if ((d.type === 'me' || d.type === 'opponent') && byPly[d.ply + 1]) highlights.set(byPly[d.ply + 1].id, d.type === 'me' ? 'hl-bad' : 'hl-warn');
    if (g.analysis) for (const f of g.analysis.flags) if (byPly[f.ply + 1]) highlights.set(byPly[f.ply + 1].id, f.severity === 'blunder' ? 'hl-blunder' : 'hl-mistake');
    if (d.type === 'me' || d.type === 'opponent') byPly[d.ply + 1].comment = d.type === 'me'
      ? `You left your repertoire here. Repertoire move: ${d.expected.join(' / ')} (${d.name}).`
      : `Your opponent left your prep here (prep had ${d.expected.join(' / ')}). Good candidate to extend your repertoire.`;
    if (g.analysis) for (const f of g.analysis.flags) {
      const node = byPly[f.ply + 1];
      if (node) node.comment = `${node.comment ? node.comment + ' ' : ''}${f.severity === 'blunder' ? '??' : '?'} Engine: ${f.played} loses ${f.loss.toFixed(1)}; best was ${f.best}.`;
    }
    const analyzeLabel = g.analysis ? 'Re-analyze my moves' : 'Analyze my moves (SF19)';
    const analyzeBtn = h('button', { class: 'btn small', onclick: async () => {
      analyzeBtn.disabled = true;
      const here = board;
      try {
        const kind = await getSetting('engineKind', 'lite');
        await engine.start(kind, await getSetting('bridgeUrl', 'ws://localhost:8765'));
        const review = startReview(engine, g, { depth: await getSetting('gameDepth', 12) });
        followReview(review, here);
        await review.done;
        toast('Analysis done');
      } catch (e) { toast(e.message); analyzeBtn.disabled = false; analyzeBtn.textContent = analyzeLabel; }
    } }, analyzeLabel);
    // Show a review's progress, then its result, for as long as `on` is the board on screen.
    const followReview = (review, on) => {
      const show = (p) => (analyzeBtn.textContent = `Analyzing ${Math.round(p * 100)}%`);
      analyzeBtn.disabled = true;
      show(review.progress);
      review.onProgress = show;
      review.done.then(() => {
        if (closed || board !== on) return;
        let at = on.node; // stay at the move you had stepped to (or where your own line left the game)
        while (at.parent && !byPly.includes(at)) at = at.parent;
        openGame(id, at.fen);
      }, () => { analyzeBtn.disabled = false; analyzeBtn.textContent = analyzeLabel; });
    };
    const flagList = g.analysis && g.analysis.flags.length
      ? h('div', { class: 'card compact' }, h('b', {}, 'Engine flags'), ...g.analysis.flags.map((f) => h('div', { class: 'flag', onclick: () => board.goto(byPly[f.ply + 1]) }, `${moveNo(f.ply)}${f.played} ${f.severity === 'blunder' ? '??' : '?'} (−${f.loss.toFixed(1)}) · best ${f.best}`)))
      : '';
    root.append(h('div', { class: 'toolbar' },
      h('button', { class: 'btn small', onclick: home }, '‹ Games'),
      h('div', { class: 'spacer' }),
      analyzeBtn,
      h('button', { class: 'btn small', title: 'Take the moves up to this position to the free board, to explore and save into a chapter', onclick: () => navigate('study', { freePgn: board.linePgn() }) }, 'Open on free board'),
      h('a', { class: 'btn small', href: g.id, target: '_blank', rel: 'noopener' }, g.source === 'lichess' ? 'Lichess' : 'Chess.com')));
    const host = h('div');
    root.append(host);
    const at = fen ? byPly.find((x) => fenKey(x.fen) === fenKey(fen)) : null;
    const start = at || ((d.type === 'me' || d.type === 'opponent') ? byPly[d.ply + 1] : null);
    board = new StudyBoard(host, {
      root: tree, title: `${g.white} (${g.whiteRating}) – ${g.black} (${g.blackRating}) · ${g.myResult}`,
      orientation: g.myColor, startNode: start, highlights, extra: flagList,
      onTransposition: (e, fen) => navigate('study', { chapter: e.id, fen }),
    });
    if (runningReview(id)) followReview(runningReview(id), board);
  }

  if (params.game) openGame(params.game, params.fen); else home();
  return { destroy() { closed = true; if (board) board.destroy(); } };
}

export { fenKey };
