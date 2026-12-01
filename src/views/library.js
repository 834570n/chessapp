// GM Library tab: play through master games; import PGN collections; search.
import { h, clear, toast, pickFile, menu } from '../ui.js';
import { chaptersBySet, getChapter, deleteChapter } from '../db.js';
import { parseGame, mainline, fenKey } from '../pgn.js';
import { importPgnText } from '../repertoire.js';
import { StudyBoard } from '../board.js';
import { invalidateLocalExplorer } from '../explorer.js';

export function libraryView(root, params, navigate) {
  let board = null;
  let query = sessionStorage.getItem('libQuery') || '';

  async function home() {
    if (board) { board.destroy(); board = null; }
    clear(root);
    const all = await chaptersBySet('library');
    const search = h('input', { class: 'input', placeholder: 'Search player, event, ECO, year…', value: query });
    const list = h('div', { class: 'list' });
    const count = h('span', { class: 'muted small' });
    const render = () => {
      clear(list);
      const q = query.toLowerCase().trim();
      const terms = q.split(/\s+/).filter(Boolean);
      const hits = all.filter((c) => {
        const hay = `${c.headers?.White} ${c.headers?.Black} ${c.headers?.Event} ${c.headers?.ECO} ${c.headers?.Date} ${c.name}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      });
      count.textContent = `${hits.length} of ${all.length} games`;
      for (const c of hits.slice(0, 200)) {
        const hd = c.headers || {};
        list.append(h('div', { class: 'row', onclick: () => openGame(c.id) },
          h('div', { class: 'row-main' },
            h('div', { class: 'row-title' }, `${hd.White || '?'} – ${hd.Black || '?'}`),
            h('div', { class: 'row-sub' }, [hd.Event, hd.Date && hd.Date.slice(0, 4), hd.ECO, hd.Result].filter((x) => x && x !== '?').join(' · '))),
          h('span', { class: 'chev' }, '›')));
      }
      if (hits.length > 200) list.append(h('div', { class: 'empty' }, 'Showing the first 200; refine the search.'));
    };
    search.addEventListener('input', () => { query = search.value; sessionStorage.setItem('libQuery', query); render(); });
    root.append(
      h('div', { class: 'toolbar' }, search, h('button', { class: 'btn small', onclick: importGames }, 'Import PGN')),
      h('div', { class: 'muted small pad' }, count, ' · Import any PGN collection (for example from pgnmentor.com or theweekinchess.com) while online; it stays available offline.'),
      list,
    );
    render();
  }

  async function importGames() {
    const f = await pickFile('.pgn,text/plain');
    if (!f) return;
    toast('Importing…');
    try {
      const n = await importPgnText(f.text, 'library', { prefix: `u${Date.now().toString(36)}` });
      invalidateLocalExplorer('library');
      toast(`Imported ${n} game(s)`);
      home();
    } catch (e) { toast(`Import failed: ${e.message}`); }
  }

  async function openGame(id, fen = null) {
    const c = await getChapter(id);
    if (board) board.destroy();
    clear(root);
    const { headers, root: tree } = parseGame(c.pgn);
    // Opened from "games that reached this position": start there.
    const at = fen ? mainline(tree).find((n) => fenKey(n.fen) === fenKey(fen)) : null;
    root.append(h('div', { class: 'toolbar' },
      h('button', { class: 'btn small', onclick: home }, '‹ Library'),
      h('div', { class: 'spacer' }),
      h('button', { class: 'btn small', title: 'Take the moves up to this position to the free board, to explore and save into a chapter', onclick: () => navigate('study', { freePgn: board.linePgn() }) }, 'Open on free board'),
      menu([{ label: 'Remove from library…', danger: true, onclick: async () => { if (confirm('Remove this game from the library?')) { await deleteChapter(c.id); invalidateLocalExplorer('library'); home(); } } }])));
    const host = h('div');
    root.append(host);
    board = new StudyBoard(host, {
      root: tree, headers, startNode: at || undefined,
      onTransposition: (e, fen) => navigate('study', { chapter: e.id, fen }),
      title: `${headers.White || '?'} – ${headers.Black || '?'} · ${[headers.Event, headers.Date].filter(Boolean).join(', ')} · ${headers.Result || ''}`,
    });
  }

  if (params && params.game) openGame(params.game, params.fen); else home();
  return { destroy() { if (board) board.destroy(); } };
}
