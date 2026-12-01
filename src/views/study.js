// Study tab: chapter browser for repertoire / plans, and the study board.
import { h, clear, toast, pickFile, download } from '../ui.js';
import { chaptersBySet, getChapter, deleteChapter } from '../db.js';
import { parseGame, toPgn, walkTree, fenKey } from '../pgn.js';
import { importPgnText, saveChapterTree } from '../repertoire.js';
import { syncSrsFromChapters } from '../srs.js';
import { StudyBoard } from '../board.js';

const SETS = [
  { id: 'white', label: 'White' },
  { id: 'black', label: 'Black' },
  { id: 'plans', label: 'Plans' },
];

export function studyView(root, params, navigate) {
  let board = null;
  const state = { set: params.set || sessionStorage.getItem('studySet') || 'white' };

  async function showList() {
    if (board) { board.destroy(); board = null; }
    clear(root);
    const chips = h('div', { class: 'chips' }, ...SETS.map((s) => h('button', {
      class: `chip ${state.set === s.id ? 'active' : ''}`,
      onclick: () => { state.set = s.id; sessionStorage.setItem('studySet', s.id); showList(); },
    }, s.label)));
    const list = h('div', { class: 'list' });
    const chapters = await chaptersBySet(state.set);
    for (const ch of chapters) {
      list.append(h('div', { class: 'row', onclick: () => openChapter(ch.id) },
        h('div', { class: 'row-main' }, h('div', { class: 'row-title' }, ch.name),
          h('div', { class: 'row-sub' }, ch.kind === 'game' ? 'Annotated game' : ch.kind === 'plan' ? 'Plan · try it as a lesson' : `Repertoire · ${ch.orientation}`)),
        h('span', { class: 'chev' }, '›')));
    }
    if (!chapters.length) list.append(h('div', { class: 'empty' }, 'No chapters yet.'));
    root.append(
      h('div', { class: 'toolbar' }, chips,
        h('div', { class: 'spacer' }),
        h('button', { class: 'btn small', onclick: importChapters }, 'Import PGN'),
        h('button', { class: 'btn small', onclick: exportSet }, 'Export'),
        h('button', { class: 'btn small', onclick: () => openExplore() }, 'Free board')),
      list,
    );
  }

  async function importChapters() {
    const f = await pickFile('.pgn,text/plain');
    if (!f) return;
    try {
      const n = await importPgnText(f.text, state.set);
      const added = await syncSrsFromChapters();
      toast(`Imported ${n} chapter(s)${added ? `, ${added} new drill positions` : ''}`);
      showList();
    } catch (e) { toast(`Import failed: ${e.message}`); }
  }

  async function exportSet() {
    const chapters = await chaptersBySet(state.set);
    download(`repertoire_${state.set}.pgn`, chapters.map((c) => c.pgn.trim()).join('\n\n') + '\n', 'application/x-chess-pgn');
  }

  function openExplore() {
    if (board) board.destroy();
    clear(root);
    const { root: tree } = parseGame('*');
    root.append(h('div', { class: 'toolbar' }, h('button', { class: 'btn small', onclick: showList }, '‹ Chapters')));
    const host = h('div');
    root.append(host);
    board = new StudyBoard(host, { root: tree, title: 'Free board: move pieces to explore, SF19 to analyze' });
  }

  async function openChapter(id, startFen = null) {
    const ch = await getChapter(id);
    if (!ch) { toast('Chapter not found'); return showList(); }
    if (board) board.destroy();
    clear(root);
    const { headers, root: tree } = parseGame(ch.pgn);
    let start = null;
    if (startFen) walkTree(tree, (n) => { if (!start && fenKey(n.fen) === fenKey(startFen)) start = n; });
    const lessonBtn = h('button', { class: 'btn small', onclick: () => navigate('drill', { lessonChapter: ch.id }) }, ch.kind === 'plan' ? 'Play as lesson' : 'Drill this chapter');
    root.append(h('div', { class: 'toolbar' },
      h('button', { class: 'btn small', onclick: showList }, '‹ Chapters'),
      h('div', { class: 'spacer' }),
      ch.kind !== 'game' ? lessonBtn : '',
      h('button', { class: 'btn small danger', onclick: async () => {
        const bundled = ch.id.startsWith('b-');
        if (!confirm(`Delete this chapter?${bundled ? ' It is one of the bundled chapters; Settings > Reload bundled files brings it back.' : ''}`)) return;
        await deleteChapter(ch.id);
        await syncSrsFromChapters();
        showList();
      } }, 'Delete')));
    const host = h('div');
    root.append(host);
    board = new StudyBoard(host, {
      root: tree, headers, title: ch.name, orientation: ch.orientation, startNode: start,
      editable: ch.kind !== 'game',
      onSave: async (r) => {
        await saveChapterTree(ch, headers, r);
        const added = await syncSrsFromChapters();
        toast(`Saved${added ? `; ${added} new drill positions` : ''}`);
      },
    });
  }

  if (params.chapter) openChapter(params.chapter, params.fen);
  else showList();

  return { destroy() { if (board) board.destroy(); } };
}

export { toPgn };
