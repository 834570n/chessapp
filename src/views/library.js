// The Library, a page of My Games: master games and club games. Every game opens in the shared review screen.
import { h, clear, toast, pickFile, menu } from '../ui.js';
import { chaptersBySet, getChapter, putChapter, deleteChapter, getSetting } from '../db.js';
import { splitGames, parseHeaders } from '../pgn.js';
import { importPgnText } from '../repertoire.js';
import { fetchClubPgn } from '../lichess.js';
import { openReview, libraryReviewGame } from '../gameReview.js';
import { invalidateLocalExplorer } from '../explorer.js';
import { gamesTabs } from './gamesTabs.js';

const LEVELS = [{ id: 'master', label: 'Masters' }, { id: 'club', label: 'Club' }];
export const levelOf = (c) => (c.level === 'club' ? 'club' : 'master');

// PGN text without the games that are already in the library (matched by their web address).
export function newGamesOnly(text, existing) {
  const site = (pgn) => { const s = parseHeaders(pgn).Site; return /^https:\/\//.test(s || '') ? s : null; };
  const have = new Set(existing.map((c) => site(c.pgn)).filter(Boolean));
  return splitGames(text).filter((g) => !have.has(site(g)));
}

export function libraryView(root, params, navigate) {
  let screen = null; // the open review, if any
  let closed = false;
  const close = () => { if (screen) screen.destroy(); screen = null; };
  let query = sessionStorage.getItem('libQuery') || '';
  let level = sessionStorage.getItem('libLevel') === 'club' ? 'club' : 'master';

  async function home() {
    close();
    const all = await chaptersBySet('library');
    const token = await getSetting('lichessToken', '');
    if (closed) return;
    clear(root);
    const pool = all.filter((c) => levelOf(c) === level);
    const search = h('input', { class: 'input', placeholder: 'Player, event, year…', value: query });
    const list = h('div', { class: 'list' });
    const count = h('span', { class: 'muted small' });
    const render = () => {
      clear(list);
      const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
      const hits = pool.filter((c) => {
        const hay = `${c.headers?.White} ${c.headers?.Black} ${c.headers?.Event} ${c.headers?.ECO} ${c.headers?.Date} ${c.name}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      });
      count.textContent = `${hits.length} of ${pool.length} games`;
      for (const c of hits.slice(0, 200)) {
        const hd = c.headers || {};
        const blunders = c.analysis ? c.analysis.flags.filter((f) => f.severity === 'blunder').length : null;
        list.append(h('div', { class: 'row', onclick: () => openGame(c.id) },
          h('div', { class: 'row-main' },
            h('div', { class: 'row-title' }, `${hd.White || '?'} – ${hd.Black || '?'}`),
            h('div', { class: 'row-sub' }, [hd.Event, hd.Date && hd.Date.slice(0, 4), hd.ECO, hd.Result].filter((x) => x && !/^\?+$/.test(x)).join(' · ')),
            blunders !== null ? h('div', {}, h('span', { class: `badge ${blunders ? 'bad' : 'ok'}` }, `Reviewed · ${blunders || 'no'} ${blunders === 1 ? 'blunder' : 'blunders'}`)) : ''),
          h('span', { class: 'chev' }, '›')));
      }
      if (hits.length > 200) list.append(h('div', { class: 'empty' }, 'Showing the first 200; refine the search.'));
      if (!pool.length) list.append(h('div', { class: 'empty' }, level === 'club' ? 'No club games yet. Import a PGN, or add games from Lichess above.' : 'No master games yet. Import a PGN.'));
    };
    search.addEventListener('input', () => { query = search.value; sessionStorage.setItem('libQuery', query); render(); });
    root.append(
      gamesTabs('library', { navigate }),
      h('div', { class: 'chips' }, ...LEVELS.map((l) => h('button', {
        class: `chip ${level === l.id ? 'active' : ''}`,
        onclick: () => { level = l.id; sessionStorage.setItem('libLevel', level); home(); },
      }, `${l.label} (${all.filter((c) => levelOf(c) === l.id).length})`))),
      h('div', { class: 'toolbar' }, search, h('button', { class: 'btn small', onclick: importGames }, 'Import PGN')),
      level === 'club' ? lichessRow(token) : '',
      h('div', { class: 'muted small pad' }, count, level === 'club'
        ? ' · Games between club players: opponents to prepare for, clubmates, or players at your level.'
        : ' · Import any PGN collection (for example from pgnmentor.com or theweekinchess.com) while online; it stays available offline.'),
      list,
    );
    render();
  }

  // Imports into the level that is showing, and says how many games were new.
  async function addPgn(text) {
    const all = await chaptersBySet('library');
    const fresh = newGamesOnly(text, all);
    const n = fresh.length ? await importPgnText(fresh.join('\n\n'), 'library', { prefix: `u${Date.now().toString(36)}`, level }) : 0;
    invalidateLocalExplorer('library');
    toast(n ? `Added ${n} game(s)` : 'No new games to add');
    if (!closed) home();
  }

  function lichessRow(token) {
    const input = h('input', { class: 'input', placeholder: 'Link or username', autocapitalize: 'off', autocorrect: 'off' });
    const btn = h('button', { class: 'btn small accent', title: 'One game from its link, or a player\'s latest 20 games', onclick: async () => {
      if (!input.value.trim()) return toast('Enter a Lichess game link or username');
      btn.disabled = true;
      try { await addPgn(await fetchClubPgn(input.value, { token })); } catch (e) { toast(e.message, 5000); } finally { btn.disabled = false; }
    } }, 'Add from Lichess');
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') btn.click(); });
    return h('div', { class: 'toolbar' }, input, btn);
  }

  async function importGames() {
    const f = await pickFile('.pgn,text/plain');
    if (!f) return;
    toast('Importing…');
    try { await addPgn(f.text); } catch (e) { toast(`Import failed: ${e.message}`); }
  }

  async function openGame(id, fen = null) {
    const c = await getChapter(id);
    if (!c) return home();
    const game = await libraryReviewGame(c);
    if (closed) return;
    close();
    const other = levelOf(c) === 'club' ? 'master' : 'club';
    const menuEl = menu([
      { label: other === 'club' ? 'Move to club games' : 'Move to master games', onclick: async () => {
        await putChapter({ ...(await getChapter(id)), level: other, updated: Date.now() });
        toast(other === 'club' ? 'Moved to club games' : 'Moved to master games');
      } },
      { label: 'Remove from library…', danger: true, onclick: async () => { if (confirm('Remove this game from the library?')) { await deleteChapter(c.id); invalidateLocalExplorer('library'); home(); } } },
    ]);
    screen = openReview(root, game, { fen, navigate, onBack: home, reopen: (at) => openGame(id, at), menuEl });
  }

  if (params && params.game) openGame(params.game, params.fen); else home();
  return { destroy() { closed = true; close(); } };
}
