// My Games tab: Chess.com sync, per-game deviation + engine review, and the "where I go wrong" report.
import { h, clear, toast, fmtDate } from '../ui.js';
import { allGames, getGame, getSetting, setSetting } from '../db.js';
import { syncLichess } from '../lichess.js';
import { syncChessCom, analyzeDeviations, analyzeGameMoves, deviationReport, gameNodes } from '../chesscom.js';
import { treeFromMoves, fenKey } from '../pgn.js';
import { makeDueNow } from '../srs.js';
import { engine } from '../engine.js';
import { StudyBoard } from '../board.js';
import { invalidateLocalExplorer } from '../explorer.js';
import { reviewGame, keyMoments, winPercent, describeEval, SEVERITY_LABEL, SEVERITY_MARK } from '../review.js';

export function gamesView(root, params, navigate) {
  let board = null;
  let tab = params.tab || 'games';

  async function home() {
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
        home();
      } catch (e) {
        status.textContent = '';
        toast(e.message, 5000);
      } finally { syncBtn.disabled = false; }
    } }, 'Sync games');
    const last = await getSetting('lastSync', 0);
    root.append(
      h('div', { class: 'card compact' }, h('div', { class: 'syncrow' }, userInput, liInput, syncBtn), h('div', { class: 'muted small' }, last ? `Last sync ${fmtDate(last)}. ` : '', status)),
      h('div', { class: 'chips' },
        h('button', { class: `chip ${tab === 'games' ? 'active' : ''}`, onclick: () => { tab = 'games'; home(); } }, 'Games'),
        h('button', { class: `chip ${tab === 'report' ? 'active' : ''}`, onclick: () => { tab = 'report'; home(); } }, 'Where I go wrong')),
    );
    const games = await allGames();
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
    if (board) board.destroy();
    clear(root);
    const nodes = gameNodes(g.pgn);
    const tree = treeFromMoves(nodes.slice(1).map((n) => n.san));
    // byPly[i] is the tree node for position i; the move from position i is byPly[i + 1].
    const byPly = [tree];
    let n = tree;
    while (n.children.length) { n = n.children[0]; byPly.push(n); }
    const plyOf = new Map(byPly.map((x, i) => [x, i]));
    const d = g.deviation || {};
    const bookPly = (d.type === 'me' || d.type === 'opponent') && byPly[d.ply + 1] ? d.ply : null;
    const a = g.analysis;
    const review = a && a.evals ? reviewGame(nodes, a, g.myColor) : { moments: [] };
    const momentAt = new Map(review.moments.map((m) => [m.ply, m]));
    const keys = keyMoments(review.moments, bookPly);
    const highlights = new Map();
    if (bookPly !== null) highlights.set(byPly[bookPly + 1].id, d.type === 'me' ? 'hl-bad' : 'hl-warn');
    for (const m of review.moments) {
      if (!m.mine && m.severity === 'inaccuracy') continue;
      highlights.set(byPly[m.ply + 1].id, `hl-${m.severity}${m.mine ? '' : ' hl-theirs'}`);
    }
    const goPly = (ply) => board.goto(byPly[Math.max(0, Math.min(byPly.length - 1, ply))]);

    const analyzeBtn = h('button', { class: `btn small ${a && a.version === 2 ? '' : 'accent'}`, onclick: async () => {
      analyzeBtn.disabled = true;
      try {
        const kind = await getSetting('engineKind', 'lite');
        await engine.start(kind, await getSetting('bridgeUrl', 'ws://localhost:8765'));
        await analyzeGameMoves(engine, g, { depth: await getSetting('gameDepth', 12), onProgress: (p) => (analyzeBtn.textContent = `Analyzing ${Math.round(p * 100)}%`) });
        toast('Analysis done');
        openGame(id, board ? board.node.fen : null);
      } catch (e) { toast(e.message); analyzeBtn.disabled = false; }
    } }, !a ? 'Analyze game (SF19)' : a.version === 2 ? 'Re-analyze' : 'Re-analyze for explanations');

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

    const sideName = (m) => (m.mine ? 'You' : 'Opponent');
    function coach(node) {
      const ply = plyOf.get(node) ?? 0;
      const moveFrom = ply - 1; // the move that led here
      const m = momentAt.get(moveFrom);
      const prevK = [...keys].reverse().find((k) => k.ply < moveFrom);
      const nextK = keys.find((k) => k.ply > moveFrom);
      const label = (k) => `${moveNo(k.ply)}${byPly[k.ply + 1].san}`;
      const body = [];
      if (m) {
        body.push(h('div', { class: 'coach-head' },
          h('span', { class: `sev ${m.severity}` }, `${SEVERITY_MARK[m.severity]} ${SEVERITY_LABEL[m.severity]}`),
          h('b', {}, m.san), h('span', { class: 'muted small' }, `${sideName(m)} · ${describeEval(m.before, m.side)} → ${describeEval(m.after, m.side)}`)));

        body.push(h('p', { class: 'coach-text' }, m.text));
        if (m.better) body.push(h('p', { class: 'coach-better' }, m.better));
      }
      if (bookPly !== null && moveFrom === bookPly) {
        body.push(h('p', { class: 'coach-book' }, d.type === 'me'
          ? `You left your repertoire here. Your book move: ${d.expected.join(' / ')} (${d.name}).`
          : `Your opponent left your prep here (it had ${d.expected.join(' / ')}). A good spot to extend your repertoire.`));
      }
      if (!body.length) {
        if (!a) body.push(h('p', { class: 'muted coach-text' }, 'Analyze the game to see the key moments explained move by move.'));
        else {
          const sc = a.evals[ply];
          const me = g.myColor;
          body.push(h('p', { class: 'muted coach-text' }, ply === 0
            ? `${keys.length} key moment${keys.length === 1 ? '' : 's'} in this game. Tap › to step through them.`
            : `${moveNo(moveFrom)}${node.san} · ${sc !== undefined ? `${describeEval(sc, me)} for you` : ''}`));
        }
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
          h('span', { class: `sev ${m ? m.severity : 'book'}` }, m ? SEVERITY_MARK[m.severity] : '📖'), ' ',
          `${moveNo(k.ply)}${byPly[k.ply + 1].san}`, ' ',
          h('span', { class: 'muted' }, m ? `${sideName(m)} · ${SEVERITY_LABEL[m.severity]}` : 'Left book'));
      })) : '';

    const title = `${g.white} (${g.whiteRating}) – ${g.black} (${g.blackRating}) · ${g.myResult}`;
    root.append(h('div', { class: 'toolbar game-bar' },
      h('button', { class: 'btn small', onclick: home, 'aria-label': 'Back to games' }, '‹'),
      h('div', { class: 'game-title', title }, title),
      analyzeBtn));
    const links = h('div', { class: 'btnrow' },
      h('button', { class: 'btn small', title: 'Take the moves up to this position to the free board, to explore and save into a chapter', onclick: () => navigate('study', { freePgn: board.linePgn() }) }, 'Open on free board'),
      h('a', { class: 'btn small', href: g.id, target: '_blank', rel: 'noopener' }, g.source === 'lichess' ? 'View on Lichess' : 'View on Chess.com'));
    const host = h('div');
    root.append(host);
    const at = fen ? byPly.find((x) => fenKey(x.fen) === fenKey(fen)) : null;
    const start = at || (bookPly !== null && !a ? byPly[bookPly + 1] : null);
    board = new StudyBoard(host, {
      root: tree, orientation: g.myColor, startNode: start, highlights, extra: h('div', {}, momentList, links), coach,
      onTransposition: (e, fen) => navigate('study', { chapter: e.id, fen }),
    });
  }

  if (params.game) openGame(params.game, params.fen); else home();
  return { destroy() { if (board) board.destroy(); } };
}

export { fenKey };
