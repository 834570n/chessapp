// My Games tab: Chess.com sync, per-game deviation + engine review, and the "where I go wrong" report.
import { h, clear, toast, fmtDate } from '../ui.js';
import { allGames, getGame, getSetting, setSetting } from '../db.js';
import { syncLichess } from '../lichess.js';
import { syncChessCom, refreshDeviations, deviationReport } from '../chesscom.js';
import { makeDueNow, seenKeys } from '../srs.js';
import { fenKey } from '../pgn.js';
import { invalidateLocalExplorer } from '../explorer.js';
import { engine } from '../engine.js';
import { BATCH, mistakeList, readyMistakes, waitingForReview, reviewBatch, runningBatch } from '../mistakes.js';
import { openReview, myReviewGame, moveNo } from '../gameReview.js';

export function gamesView(root, params, navigate) {
  let screen = null; // the open review, if any
  let closed = false; // another tab is on screen: leave the page alone
  const close = () => { if (screen) screen.destroy(); screen = null; };
  let tab = params.tab || 'games';

  let drawn = 0; // only the latest call of home() may draw
  async function home() {
    if (closed) return;
    const turn = ++drawn;
    const stale = () => closed || turn !== drawn;
    close();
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
        const onProgress = (m) => (status.textContent = m);
        const before = (await allGames()).length;
        // One site failing must not hold back the games from the other.
        const failed = [];
        const from = async (site, sync) => { try { await sync(); } catch (e) { failed.push(`${site}: ${e.message}`); } };
        if (u) await from('Chess.com', () => syncChessCom(u, { months, onProgress }));
        if (li) await from('Lichess', async () => syncLichess(li, { token: await getSetting('lichessToken', ''), onProgress }));
        const n = (await allGames()).length - before;
        status.textContent = 'Comparing with your repertoire…';
        await refreshDeviations();
        invalidateLocalExplorer('mine');
        if (failed.length < (u ? 1 : 0) + (li ? 1 : 0)) await setSetting('lastSync', Date.now());
        toast([failed.length && !n ? '' : `Synced: ${n} new game(s)`, ...failed].filter(Boolean).join('. '), failed.length ? 6000 : undefined);
        if (!screen) home(); // not if you opened a game meanwhile
      } catch (e) {
        status.textContent = '';
        toast(e.message, 5000);
      } finally { syncBtn.disabled = false; }
    } }, 'Sync games');
    const last = await getSetting('lastSync', 0);
    if (stale()) return;
    root.append(
      h('div', { class: 'card compact' }, h('div', { class: 'syncrow' }, userInput, liInput, syncBtn), h('div', { class: 'muted small' }, last ? `Last sync ${fmtDate(last)}. ` : '', status)),
      h('div', { class: 'chips' },
        h('button', { class: `chip ${tab === 'games' ? 'active' : ''}`, onclick: () => { tab = 'games'; home(); } }, 'Games'),
        h('button', { class: `chip ${tab === 'report' ? 'active' : ''}`, onclick: () => { tab = 'report'; home(); } }, 'Where I go wrong')),
    );
    await refreshDeviations(); // your lines may have changed since the last visit
    const games = await allGames();
    const seen = await seenKeys();
    if (stale()) return;
    if (!games.length) { root.append(h('div', { class: 'empty' }, 'No games yet. Enter your Chess.com and/or Lichess username and tap Sync games (needs a connection once).')); return; }
    const mistakes = await mistakesCard(games);
    if (stale()) return;
    root.append(mistakes);
    if (tab === 'report') return report(games, seen);
    const list = h('div', { class: 'list' });
    for (const g of games.slice(0, 300)) {
      const d = g.deviation || {};
      const badge = d.type === 'me' && !seen.has(fenKey(d.fen)) ? h('span', { class: 'badge' }, `Not learned yet: ${moveNo(d.ply)}${d.played}`)
        : d.type === 'me' ? h('span', { class: 'badge bad' }, `You left book: ${moveNo(d.ply)}${d.played}`)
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

  // Practise your mistakes, and review the latest games to find more of them.
  async function mistakesCard(games) {
    const list = mistakeList(games, await getSetting('mistakeCards', {}));
    const ready = readyMistakes(list).length;
    const waiting = waitingForReview(games);
    const status = h('p', { class: 'muted small', 'aria-live': 'polite' });
    const n = Math.min(BATCH, waiting.length);
    const reviewBtn = h('button', { class: `btn ${ready ? '' : 'accent'}`, onclick: () => (runningBatch() ? stop() : review()) }, `Analyze my latest ${n === 1 ? 'game' : `${n} games`}`);
    const show = (b) => {
      reviewBtn.textContent = b.stopping ? 'Stopping after this game…' : 'Stop';
      reviewBtn.disabled = b.stopping;
      status.textContent = `Analyzing game ${Math.min(b.done + 1, b.total)} of ${b.total}: ${Math.round(b.progress * 100)}%. You can use the rest of the app meanwhile.`;
    };
    const stop = () => { runningBatch().stopping = true; show(runningBatch()); };
    const follow = async (finished) => {
      runningBatch().onChange = show;
      show(runningBatch());
      try { await finished; } catch (e) { toast(`Analysis stopped: ${e.message}`, 5000); }
      if (!closed && !screen) home();
    };
    const review = async () => {
      reviewBtn.disabled = true;
      try {
        await engine.start(await getSetting('engineKind', 'lite'), await getSetting('bridgeUrl', 'ws://localhost:8765'));
        const finished = reviewBatch(engine, waiting.slice(0, BATCH), { depth: await getSetting('gameDepth', 12) });
        reviewBtn.disabled = false;
        follow(finished);
      } catch (e) { toast(e.message, 5000); reviewBtn.disabled = false; }
    };
    if (runningBatch()) follow(runningBatch().finished);
    if (!list.length && !waiting.length) return '';
    return h('div', { class: 'card' }, h('h2', {}, 'Learn from my mistakes'),
      h('p', {}, ready ? `${ready} position${ready === 1 ? '' : 's'} from your games where you can find a better move.`
        : list.length ? 'Nothing to repeat right now. Analyze more games, or come back later.'
          : 'Analyze your games, and your biggest mistakes become positions to practise.'),
      h('div', { class: 'btnrow' },
        ready ? h('button', { class: 'btn accent', onclick: () => navigate('mistakes') }, 'Practise my mistakes') : '',
        waiting.length || runningBatch() ? reviewBtn : ''), status);
  }

  function resultIcon(s) { return s === 1 ? '🟢' : s === 0.5 ? '⚪' : '🔴'; }

  function report(games, seen) {
    const r = deviationReport(games.filter((g) => g.source !== 'practice'), seen); // real games only
    const section = (title, items, kind) => {
      const box = h('div', { class: 'card' }, h('h2', {}, title));
      if (!items.length) box.append(h('p', { class: 'muted' }, 'Nothing here yet.'));
      for (const it of items.slice(0, 25)) {
        const played = [...it.played.entries()].sort((a, b) => b[1] - a[1]).map(([m, c]) => `${m}${c > 1 ? ` ×${c}` : ''}`).join(', ');
        box.append(h('div', { class: 'row' },
          h('div', { class: 'row-main' },
            h('div', { class: 'row-title' }, `${it.count} game(s) · ${it.name}`),
            h('div', { class: 'row-sub' }, kind !== 'theirs' ? `You played ${played}; your repertoire says ${it.expected.join(' / ')}` : `Opponents played ${played}; your prep has ${it.expected.join(' / ')}`),
            h('div', { class: 'row-sub' }, `Score ${it.score}/${it.count}`)),
          h('div', { class: 'col-btns' },
            h('button', { class: 'btn small', onclick: () => navigate('study', { chapter: it.chapterId, fen: it.fen }) }, 'Study'),
            kind === 'me' ? h('button', { class: 'btn small accent', onclick: async () => { const ok = await makeDueNow(it.key); toast(ok ? 'Added to today’s drill' : 'Position not in drill set'); } }, 'Drill now') : '')));
      }
      return box;
    };
    root.append(
      section('Positions where you left your repertoire', r.mine, 'me'),
      r.unlearned.length ? section('Not learned yet: moves your lines will teach you', r.unlearned, 'unlearned') : '',
      section('Positions where your prep ran out (opponent deviated)', r.theirs, 'theirs'),
      h('p', { class: 'muted small' }, `${r.outOf.complete} game(s) followed your prep to its end; ${r.outOf.none} never entered your repertoire. Tap Study on a prep-ran-out position, find a reply with SF19, then Save line to chapter to extend your repertoire.`),
    );
  }

  async function openGame(id, fen = null) {
    await refreshDeviations();
    const g = await getGame(id);
    const seen = await seenKeys();
    if (closed) return;
    if (!g) return home();
    close();
    drawn++;
    screen = openReview(root, myReviewGame(g, seen), { fen, navigate, onBack: home, reopen: (at) => openGame(id, at) });
  }

  if (params.game) openGame(params.game, params.fen); else home();
  return { destroy() { closed = true; close(); } };
}
