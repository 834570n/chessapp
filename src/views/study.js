// Study tab: chapter browser for repertoire / plans, and the study board.
import { h, clear, toast, pickFile, download } from '../ui.js';
import { chaptersBySet, getChapter, deleteChapter, getSetting, allChapters } from '../db.js';
import { parseGame, toPgn, walkTree, fenKey } from '../pgn.js';
import { importPgnText, saveChapterTree, repertoireIndex, createChapter, addLineToChapter, readPosition } from '../repertoire.js';
import { syncSrsFromChapters } from '../srs.js';
import { StudyBoard, pathTo } from '../board.js';
import { findGaps } from '../gaps.js';
import { explore, SOURCES } from '../explorer.js';
import { explorerOptions } from '../explorerPanel.js';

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
        h('button', { class: 'btn small', onclick: () => newChapterForm(list) }, 'New chapter'),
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

  // Free board: explore from the start, a pasted FEN or pasted PGN, then keep what you
  // found by saving it into a chapter.
  function openExplore(tree = parseGame('*').root) {
    if (board) board.destroy();
    clear(root);
    const panel = h('div');
    root.append(h('div', { class: 'toolbar' },
      h('button', { class: 'btn small', onclick: showList }, '‹ Chapters'),
      h('div', { class: 'spacer' }),
      h('button', { class: 'btn small', onclick: () => pastePanel(panel) }, 'Paste FEN / PGN'),
      h('button', { class: 'btn small accent', onclick: () => saveToChapterPanel(panel) }, 'Save to chapter…')), panel);
    const host = h('div');
    root.append(host);
    board = new StudyBoard(host, { root: tree, title: 'Free board: move pieces to explore, then save the moves into a chapter' });
  }

  function pastePanel(panel) {
    const ta = h('textarea', { class: 'input note-input', rows: 3, placeholder: 'A FEN, or PGN moves such as 1. e4 c5 2. Nf3 (2. c3) d6' });
    const load = () => {
      try { openExplore(readPosition(ta.value).root); } catch (e) { toast(e.message); }
    };
    clear(panel).append(h('div', { class: 'card compact' }, ta, h('div', { class: 'btnrow' },
      h('button', { class: 'btn small accent', onclick: load }, 'Load'),
      h('button', { class: 'btn small', onclick: () => clear(panel) }, 'Cancel'))));
    ta.focus();
  }

  async function saveToChapterPanel(panel) {
    const chapters = (await allChapters()).filter((c) => c.kind !== 'game' && c.set !== 'library');
    const label = (c) => `${c.set === 'plans' ? 'Plan' : c.orientation === 'white' ? 'White' : 'Black'} · ${c.name}`;
    const sel = h('select', { class: 'select' },
      h('option', { value: '' }, '+ New chapter…'),
      ...chapters.map((c) => h('option', { value: c.id }, label(c))));
    const name = h('input', { class: 'input', placeholder: 'New chapter name' });
    const set = h('select', { class: 'select' }, ...SETS.map((s) => h('option', { value: s.id }, s.label)));
    set.value = state.set;
    const newFields = h('div', { class: 'syncrow' }, name, set);
    sel.addEventListener('change', () => newFields.classList.toggle('hidden', !!sel.value));
    const go = async () => {
      const tree = board.root;
      if (!tree.children.length && sel.value) return toast('Play some moves first');
      try {
        const id = sel.value || (await createChapter(set.value, name.value, { fen: tree.fen })).id;
        const r = await addLineToChapter(id, tree);
        if (!r) return toast('That chapter never reaches this starting position. Pick another chapter or make a new one.');
        const drill = await syncSrsFromChapters();
        toast(`Added ${r.added} move${r.added === 1 ? '' : 's'}${drill ? `; ${drill} new drill positions` : ''}`);
        openChapter(id, board.node.fen);
      } catch (e) { toast(e.message); }
    };
    clear(panel).append(h('div', { class: 'card compact' },
      h('div', { class: 'muted small' }, 'Every move on this board is added to the chapter; moves it already has are kept as they are.'),
      sel, newFields, h('div', { class: 'btnrow' },
        h('button', { class: 'btn small accent', onclick: go }, 'Save'),
        h('button', { class: 'btn small', onclick: () => clear(panel) }, 'Cancel'))));
  }

  function newChapterForm(list) {
    const name = h('input', { class: 'input', placeholder: `New ${SETS.find((s) => s.id === state.set).label} chapter name` });
    const create = async () => {
      try {
        const ch = await createChapter(state.set, name.value);
        openChapter(ch.id);
      } catch (e) { toast(e.message); }
    };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') create(); });
    list.prepend(h('div', { class: 'card compact' }, h('div', { class: 'syncrow' }, name,
      h('button', { class: 'btn accent', onclick: create }, 'Create'))));
    name.focus();
  }

  function canLeave() {
    return !(board && board.dirty) || confirm('This chapter has unsaved changes. Leave without saving?');
  }

  async function openChapter(id, startFen = null) {
    const ch = await getChapter(id);
    if (!ch) { toast('Chapter not found'); return showList(); }
    if (board) board.destroy();
    clear(root);
    const { headers, root: tree } = parseGame(ch.pgn);
    let start = null;
    if (startFen) walkTree(tree, (n) => { if (!start && fenKey(n.fen) === fenKey(startFen)) start = n; });
    const gapsEl = h('div');
    const gapsBtn = h('button', { class: 'btn small', onclick: () => runGaps(ch, gapsEl, gapsBtn) }, 'Find gaps');
    const lessonBtn = h('button', { class: 'btn small', onclick: () => navigate('drill', { lessonChapter: ch.id }) }, ch.kind === 'plan' ? 'Play as lesson' : 'Drill this chapter');
    root.append(h('div', { class: 'toolbar' },
      h('button', { class: 'btn small', onclick: () => { if (canLeave()) showList(); } }, '‹ Chapters'),
      h('div', { class: 'spacer' }),
      ch.kind === 'repertoire' ? gapsBtn : '',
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
      extra: gapsEl,
      onSave: async (r) => {
        await saveChapterTree(ch, headers, r);
        const added = await syncSrsFromChapters();
        toast(`Saved${added ? `; ${added} new drill positions` : ''}`);
      },
    });
  }

  // Ask the explorer about every position where the opponent is to move, and list the
  // popular replies this chapter does not cover yet.
  async function runGaps(ch, el, btn) {
    const source = await getSetting('explorerSource', 'masters');
    const label = SOURCES.find((s) => s.id === source)?.label || source;
    const opts = await explorerOptions();
    const status = h('div', { class: 'muted small' }, `Checking positions against ${label}…`);
    clear(el).append(h('div', { class: 'card compact gaps' }, h('b', {}, 'Repertoire gaps'), status));
    btn.disabled = true;
    // Replies covered by another chapter of the same colour are not gaps.
    const idx = await repertoireIndex(ch.orientation);
    const coveredElsewhere = (node, uci) => !!idx.get(fenKey(node.fen))?.moves.has(uci);
    let result;
    try {
      result = await findGaps(board.root, ch.orientation, (fen) => explore(source, fen, opts), {
        coveredElsewhere,
        onProgress: (n) => { status.textContent = `Checking positions against ${label}… ${n}`; },
      });
    } catch (e) {
      status.textContent = e.message;
      btn.disabled = false;
      return;
    }
    btn.disabled = false;
    if (destroyedBoard(el)) return;
    const box = h('div', { class: 'card compact gaps' },
      h('div', { class: 'gaps-head' }, h('b', {}, 'Repertoire gaps'), h('span', { class: 'muted small' }, `${label} · ${result.checked} positions`)),
      h('div', { class: 'small' }, `Along this chapter's lines, about ${Math.round(result.coverage * 100)}% of games stay inside your ${ch.orientation === 'white' ? 'White' : 'Black'} repertoire.`));
    if (!result.gaps.length) box.append(h('div', { class: 'muted small' }, 'No popular replies are missing. Nice.'));
    for (const g of result.gaps.slice(0, 15)) {
      const path = pathTo(g.node).slice(1).map((n) => n.uci);
      box.append(h('div', { class: 'gap', onclick: () => { board.gotoPath(path); board.setExplorer(true); } },
        h('span', { class: 'gap-line' }, lineText(g.node), ' ', h('b', {}, moveLabel(g.node, g.san))),
        h('span', { class: 'muted small' }, `${Math.round(g.share * 100)}% here · ${(g.importance * 100).toFixed(1)}% of games`)));
    }
    if (result.gaps.length) box.append(h('div', { class: 'muted small' }, 'Tap a gap to go there; the explorer shows the reply. Play it, add your answer, then Save line to chapter.'));
    clear(el).append(box);
  }

  function destroyedBoard(el) { return !el.isConnected; }

  function moveLabel(parent, san) {
    const [, stm, , , , num] = parent.fen.split(' ');
    return `${num}${stm === 'w' ? '.' : '…'}${san}`;
  }

  function lineText(node) {
    return pathTo(node).slice(1).map((n, i) => {
      const [, stm, , , , num] = n.parent.fen.split(' ');
      return stm === 'w' ? `${num}.${n.san}` : i === 0 ? `${num}…${n.san}` : n.san;
    }).join(' ') || 'Start';
  }

  if (params.chapter) openChapter(params.chapter, params.fen);
  else showList();

  return { canLeave, destroy() { if (board) board.destroy(); } };
}

export { toPgn };
