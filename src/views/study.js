// Study tab: the Opening Map (sections with everything you have in each), chapter lists by
// set, and the study board.
import { h, clear, toast, pickFile, download, menu } from '../ui.js';
import { chaptersBySet, getChapter, deleteChapter, getSetting, setSetting, allChapters } from '../db.js';
import { parseGame, toPgn, walkTree, fenKey, mainline } from '../pgn.js';
import { importPgnText, saveChapterTree, repertoireIndex, createChapter, addLineToChapter, readPosition, mergedRepertoire } from '../repertoire.js';
import { syncSrsFromChapters } from '../srs.js';
import { StudyBoard, pathTo } from '../board.js';
import { openPositionEditor } from '../positionEditor.js';
import { findGaps } from '../gaps.js';
import { explore, SOURCES, dataSource } from '../explorer.js';
import { explorerOptions, levelText } from '../explorerPanel.js';
import { GROUPS, SECTIONS, section, ancestors, children, sectionsOnLine } from '../openingMap.js';
import { loadSectionIndex } from '../sectionIndex.js';

const SETS = [
  { id: 'map', label: 'Map' },
  { id: 'white', label: 'White' },
  { id: 'black', label: 'Black' },
  { id: 'plans', label: 'Ideas' },
  { id: 'fundamentals', label: 'Basics' },
];
const SET_HELP = {
  white: 'Your White repertoire. Drilled in the Drill tab.',
  black: 'Your Black repertoire. Drilled in the Drill tab.',
  plans: 'Plans, ideas and annotated games: play them through as lessons.',
  fundamentals: 'Main lines and key ideas of the common openings, for understanding (not drilled).',
};
// Your two main openings; more can be pinned from a section's ⋯ menu.
const DEFAULT_FOCUS = ['evans', 'kid'];

// Sections in map order: each group's top-level sections, each followed by its sub-sections.
function mapOrder(groupId) {
  const out = [];
  const add = (s, depth) => { out.push({ s, depth }); for (const c of children(s.id)) add(c, depth + 1); };
  for (const s of SECTIONS.filter((x) => x.group === groupId && !x.parent)) add(s, 0);
  return out;
}

export function studyView(root, params, navigate) {
  let board = null;
  let saved = null;
  try { saved = sessionStorage.getItem('studySet'); } catch (e) { /* storage blocked */ }
  const state = { set: params.set || (SETS.some((s) => s.id === saved) ? saved : 'map'), back: null };
  const remember = (set) => { try { sessionStorage.setItem('studySet', set); } catch (e) { /* storage blocked */ } };

  function setChips() {
    return h('div', { class: 'chips' }, ...SETS.map((s) => h('button', {
      class: `chip ${state.set === s.id ? 'active' : ''}`,
      onclick: () => { state.set = s.id; remember(s.id); showList(); },
    }, s.label)));
  }

  // Plain-word badges: emoji render differently on every device (or not at all).
  function badges(t, { compact = false } = {}) {
    const b = [];
    if (t.white) b.push(h('span', { class: 'sbadge w', title: 'White repertoire chapters' }, `W ${t.white}`));
    if (t.black) b.push(h('span', { class: 'sbadge b', title: 'Black repertoire chapters' }, `B ${t.black}`));
    if (t.plans + t.models) b.push(h('span', { class: 'sbadge', title: 'Plans, ideas and model games' }, `ideas ${t.plans + t.models}`));
    if (t.fundamentals && !compact) b.push(h('span', { class: 'sbadge', title: 'Fundamentals chapters' }, `basics ${t.fundamentals}`));
    if (t.library + t.myGames) b.push(h('span', { class: 'sbadge', title: 'Library and your games' }, `games ${t.library + t.myGames}`));
    if (t.due) b.push(h('span', { class: 'sbadge due', title: 'Drill positions due' }, `${t.due} due`));
    return h('span', { class: 'sbadges' }, ...b);
  }

  // ---- Map ---------------------------------------------------------------------------------

  async function showMap() {
    const idx = await loadSectionIndex();
    const focus = await getSetting('focusSections', DEFAULT_FOCUS);
    const search = h('input', { class: 'input', type: 'search', placeholder: 'Find an opening (name or ECO)' });
    const groupsEl = h('div', { class: 'map-groups' });
    const render = () => {
      const q = search.value.trim().toLowerCase();
      clear(groupsEl);
      for (const g of GROUPS) {
        const rows = mapOrder(g.id).filter(({ s }) => !q || `${s.name} ${s.eco}`.toLowerCase().includes(q));
        if (!rows.length) continue;
        const det = h('details', { class: 'map-group', open: true },
          h('summary', {}, h('span', { class: 'mg-name' }, g.name), h('span', { class: 'muted small' }, g.eco)));
        for (const { s, depth } of rows) {
          const t = idx.total(s.id);
          const has = t.white + t.black + t.plans + t.models + t.fundamentals + t.library + t.myGames > 0;
          det.append(h('div', { class: `map-row d${Math.min(depth, 2)} ${has ? '' : 'empty'}`, onclick: () => showSection(s.id) },
            h('span', { class: 'mr-name' }, s.focus && focus.includes(s.id) ? '★ ' : '', s.name),
            h('span', { class: 'mr-eco muted' }, s.eco.split(',')[0]),
            badges(t, { compact: true })));
        }
        groupsEl.append(det);
      }
      if (!groupsEl.children.length) groupsEl.append(h('div', { class: 'empty' }, 'No opening matches.'));
    };
    search.addEventListener('input', render);
    render();

    const focusCards = focus.map((id) => section(id)).filter(Boolean).map((s) => {
      const t = idx.total(s.id);
      return h('div', { class: 'focus-card', onclick: () => showSection(s.id) },
        h('div', { class: 'fc-side muted small' }, s.focus === 'black' ? 'Your Black focus' : s.focus === 'white' ? 'Your White focus' : 'Focus'),
        h('div', { class: 'fc-name' }, s.name),
        h('div', { class: 'muted small' }, `${t.cards} positions · ${t.learned} learned`),
        t.cards ? h('div', { class: 'progress' }, h('div', { style: { width: `${(100 * t.learned) / t.cards}%` } })) : '',
        h('div', { class: 'btnrow' },
          t.cards ? h('button', { class: 'btn small accent', onclick: (e) => { e.stopPropagation(); navigate('drill', { section: s.id }); } }, t.due ? `Drill ${t.due} due` : 'Drill') : '',
          h('button', { class: 'btn small', onclick: (e) => { e.stopPropagation(); showSection(s.id); } }, 'Open')));
    });

    clear(root).append(
      h('div', { class: 'toolbar' }, setChips(), h('div', { class: 'spacer' }),
        h('button', { class: 'btn small', onclick: () => openExplore() }, 'Free board'),
        menu([
          { label: 'Find gaps in all White chapters', onclick: () => runGapsAll('white', gapsEl, { disabled: false }) },
          { label: 'Find gaps in all Black chapters', onclick: () => runGapsAll('black', gapsEl, { disabled: false }) },
        ])),
      gapsEl,
      focusCards.length ? h('div', { class: 'focus-row' }, ...focusCards) : '',
      h('div', { class: 'map-search' }, search),
      groupsEl,
      idx.unplaced.length ? h('div', { class: 'card compact' }, h('b', {}, 'Not on the map yet'),
        h('div', { class: 'muted small' }, 'These chapters start from positions the map does not cover.'),
        ...idx.unplaced.map((c) => h('div', { class: 'row slim', onclick: () => openChapter(c.id, null, showMap) }, h('span', { class: 'row-title' }, c.name)))) : '',
      h('p', { class: 'muted small pad' }, 'W / B: your White and Black repertoire chapters · ideas: plans and model games · games: library and your own games. Everything you add is placed on the map by its moves.'),
    );
  }
  const gapsEl = h('div');

  // ---- Section page --------------------------------------------------------------------------

  async function showSection(id) {
    if (board) { board.destroy(); board = null; }
    const s = section(id);
    if (!s) return showList();
    const idx = await loadSectionIndex();
    const focus = await getSetting('focusSections', DEFAULT_FOCUS);
    const t = idx.total(id);
    const group = GROUPS.find((g) => g.id === s.group);
    const back = () => showSection(id);

    // Everything in this section and below, labelled with the sub-section it came from.
    const gather = (key) => {
      const out = [];
      const walk = (sid) => { for (const item of idx.own.get(sid)[key]) out.push({ item, sid }); for (const c of children(sid)) walk(c.id); };
      walk(id);
      return out;
    };
    const chapterRows = (key) => gather(key).map(({ item, sid }) => h('div', { class: 'row slim', onclick: () => openChapter(item.id, null, back) },
      h('div', { class: 'row-main' }, h('div', { class: 'row-title' }, item.name),
        sid !== id ? h('div', { class: 'row-sub' }, section(sid).name) : ''),
      h('span', { class: 'chev' }, '›')));
    const block = (title, rows, extra = '') => (rows.length ? h('div', { class: 'card compact' }, h('div', { class: 'block-head' }, h('b', {}, title), extra), ...rows) : '');

    const library = gather('library').slice(0, 30).map(({ item }) => h('div', { class: 'row slim', onclick: () => navigate('library', { game: item.id }) },
      h('div', { class: 'row-main' }, h('div', { class: 'row-title' }, `${item.headers?.White || '?'} – ${item.headers?.Black || '?'}`),
        h('div', { class: 'row-sub' }, [item.headers?.Event, item.headers?.Date?.slice(0, 4), item.headers?.Result].filter((x) => x && x !== '?').join(' · '))),
      h('span', { class: 'chev' }, '›')));
    const mine = gather('myGames').sort((a, b) => (b.item.endTime || 0) - (a.item.endTime || 0)).slice(0, 30).map(({ item: g }) => h('div', { class: 'row slim', onclick: () => navigate('games', { game: g.id }) },
      h('div', { class: 'row-main' }, h('div', { class: 'row-title' }, `${g.score === 1 ? '🟢' : g.score === 0.5 ? '⚪' : '🔴'} ${g.white} – ${g.black}`),
        h('div', { class: 'row-sub' }, `${g.myColor} · ${g.timeClass || ''}`)),
      h('span', { class: 'chev' }, '›')));

    const isFocus = focus.includes(id);
    const newHere = (set, label) => ({ label, onclick: async () => {
      const name = prompt(`Name for the new chapter in ${s.name}:`, set === 'plans' ? `${s.name} plan: ` : `${s.name}: `);
      if (!name) return;
      try {
        const ch = await createChapter(set, name, { moves: s.moves });
        openChapter(ch.id, s.fen, back);
      } catch (e) { toast(e.message); }
    } });

    const subs = children(id);
    clear(root).append(
      h('div', { class: 'toolbar' },
        h('button', { class: 'btn small', onclick: () => { state.set = 'map'; remember('map'); showList(); } }, '‹ Map'),
        h('div', { class: 'spacer' }),
        h('button', { class: 'btn small', onclick: () => openExplore(parseGame(`${s.moves} *`).root, 'end', back) }, 'Explore'),
        t.cards ? h('button', { class: 'btn small accent', onclick: () => navigate('drill', { section: id }) }, t.due ? `Drill (${t.due} due)` : 'Drill') : '',
        menu([
          newHere('white', 'New White chapter here…'),
          newHere('black', 'New Black chapter here…'),
          newHere('plans', 'New plan or notes here…'),
          { label: isFocus ? 'Remove from focus' : 'Add to focus (pin on the map)', onclick: async () => {
            await setSetting('focusSections', isFocus ? focus.filter((x) => x !== id) : [...focus, id]);
            showSection(id);
          } },
        ])),
      h('div', { class: 'crumbs muted small' },
        h('a', { href: '#', onclick: (e) => { e.preventDefault(); state.set = 'map'; showList(); } }, group.name),
        ...ancestors(id).flatMap((a) => [' › ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); showSection(a.id); } }, a.name)])),
      h('div', { class: 'section-head' },
        h('h2', {}, isFocus ? '★ ' : '', s.name),
        h('div', { class: 'muted small' }, `ECO ${s.eco}${s.core ? ' · a core opening' : ''}`),
        h('div', { class: 'section-moves' }, s.moves),
        h('p', { class: 'section-idea' }, s.idea),
        badges(t)),
      subs.length ? h('div', { class: 'sub-sections' }, ...subs.map((c) => h('button', { class: 'sub-chip', onclick: () => showSection(c.id) }, c.name, badges(idx.total(c.id), { compact: true })))) : '',
      block('Your White repertoire', chapterRows('white')),
      block('Your Black repertoire', chapterRows('black')),
      block('Plans and ideas', chapterRows('plans')),
      block('Model and annotated games', chapterRows('models')),
      block('Fundamentals', chapterRows('fundamentals')),
      block('Library games', library, h('span', { class: 'muted small' }, `${gather('library').length}`)),
      block('Your games', mine, h('span', { class: 'muted small' }, `${gather('myGames').length}`)),
      t.white + t.black + t.plans + t.models + t.fundamentals + t.library + t.myGames ? '' : h('div', { class: 'empty' },
        'Nothing here yet. Tap Explore to look at the position with the explorer, then save moves into a new chapter from the ⋯ menu.'),
    );
  }

  // ---- Lists by set ---------------------------------------------------------------------------

  async function showList() {
    if (board) { board.destroy(); board = null; }
    if (state.set === 'map') return showMap();
    clear(root);
    const idx = await loadSectionIndex();
    const chapters = await chaptersBySet(state.set);
    const list = h('div', { class: 'list' });
    // Grouped by section, in map order.
    const bySection = new Map();
    for (const ch of chapters) {
      const sid = idx.chapterSectionOf.get(ch.id) || '';
      if (!bySection.has(sid)) bySection.set(sid, []);
      bySection.get(sid).push(ch);
    }
    const order = GROUPS.flatMap((g) => mapOrder(g.id).map(({ s }) => s.id));
    for (const sid of [...order, '']) {
      const items = bySection.get(sid);
      if (!items) continue;
      const s = section(sid);
      list.append(h('div', { class: 'list-head', onclick: s ? () => showSection(sid) : undefined },
        s ? [...ancestors(sid).map((a) => `${a.name} › `), s.name].join('') : 'Not on the map'));
      for (const ch of items) {
        list.append(h('div', { class: 'row', onclick: () => openChapter(ch.id, null, showList) },
          h('div', { class: 'row-main' }, h('div', { class: 'row-title' }, ch.name),
            h('div', { class: 'row-sub' }, ch.kind === 'game' ? 'Annotated game' : ch.kind === 'plan' ? 'Plan · play it as a lesson' : ch.kind === 'fundamental' ? `Fundamentals · ${ch.orientation}` : `Repertoire · ${ch.orientation}`)),
          h('span', { class: 'chev' }, '›')));
      }
    }
    if (!chapters.length) list.append(h('div', { class: 'empty' }, 'No chapters yet.'));
    const running = { disabled: false };
    const colour = state.set === 'white' ? 'White' : 'Black';
    root.append(
      h('div', { class: 'toolbar' }, setChips(),
        h('div', { class: 'spacer' }),
        h('button', { class: 'btn small', onclick: () => openExplore() }, 'Free board'),
        h('button', { class: 'btn small', onclick: () => newChapterForm(list) }, 'New chapter'),
        menu([
          { label: `Find gaps in all ${colour} chapters`, hidden: state.set !== 'white' && state.set !== 'black', onclick: () => { if (!running.disabled) runGapsAll(state.set, gapsEl, running); } },
          { label: 'Import PGN…', onclick: importChapters },
          { label: `Export ${SETS.find((s) => s.id === state.set).label} chapters as PGN`, onclick: exportSet },
        ])),
      h('div', { class: 'muted small pad' }, SET_HELP[state.set] || ''),
      gapsEl,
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
  function openExplore(tree = parseGame('*').root, startNode = null, back = showList) {
    if (board) board.destroy();
    clear(root);
    if (startNode === 'end') startNode = mainline(tree).at(-1);
    const panel = h('div');
    root.append(h('div', { class: 'toolbar' },
      h('button', { class: 'btn small', onclick: () => back() }, '‹ Back'),
      h('div', { class: 'spacer' }),
      h('button', { class: 'btn small accent', onclick: () => saveToChapterPanel(panel) }, 'Save to chapter…'),
      menu([
        { label: 'Set up a position…', onclick: () => openSetup(board.node.fen) },
        { label: 'Paste FEN or PGN…', onclick: () => pastePanel(panel) },
      ])), panel);
    const host = h('div');
    root.append(host);
    board = new StudyBoard(host, {
      root: tree, startNode, title: 'Free board: move pieces to explore, then save the moves into a chapter',
      onTransposition: (e, fen) => openChapter(e.id, fen, () => openExplore(tree, startNode, back)),
    });
  }

  function openSetup(fen) {
    if (board) { board.destroy(); board = null; }
    clear(root);
    const host = h('div');
    root.append(host);
    const editor = openPositionEditor(host, {
      fen,
      onDone: (f) => { editor.destroy(); openExplore(readPosition(f).root); },
      onCancel: () => { editor.destroy(); openExplore(); },
    });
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
    const idx = await loadSectionIndex();
    const sets = SETS.filter((x) => x.id !== 'map');
    const sel = h('select', { class: 'select' },
      h('option', { value: '' }, '+ New chapter…'),
      ...sets.map((st) => h('optgroup', { label: st.label }, ...chapters.filter((c) => c.set === st.id).map((c) => h('option', { value: c.id }, c.name)))));
    // Suggest a chapter in the section this line reaches.
    const reached = sectionsOnLine(board.root).map((x) => x.id).reverse();
    const suggestion = reached.map((sid) => chapters.find((c) => idx.chapterSectionOf.get(c.id) === sid && (c.set === 'white' || c.set === 'black'))).find(Boolean);
    if (suggestion) sel.value = suggestion.id;
    const name = h('input', { class: 'input', placeholder: 'New chapter name' });
    const set = h('select', { class: 'select' }, ...sets.map((x) => h('option', { value: x.id }, x.label)));
    set.value = sets.some((x) => x.id === state.set) ? state.set : 'white';
    const newFields = h('div', { class: 'syncrow' }, name, set);
    newFields.classList.toggle('hidden', !!sel.value);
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

  async function openChapter(id, startFen = null, back = showList) {
    const ch = await getChapter(id);
    if (!ch) { toast('Chapter not found'); return showList(); }
    if (board) board.destroy();
    clear(root);
    const { headers, root: tree } = parseGame(ch.pgn);
    let start = null;
    if (startFen) walkTree(tree, (n) => { if (!start && fenKey(n.fen) === fenKey(startFen)) start = n; });
    const gapsEl = h('div');
    const gapsBtn = h('button', { class: 'btn small', onclick: () => runGaps(ch, gapsEl, gapsBtn) }, 'Find gaps');
    const lessonBtn = h('button', { class: 'btn small', onclick: () => navigate('drill', { lessonChapter: ch.id }) }, ch.kind === 'plan' ? 'Lesson' : 'Drill');
    root.append(h('div', { class: 'toolbar' },
      h('button', { class: 'btn small', onclick: () => { if (canLeave()) back(); } }, '‹ Back'),
      h('div', { class: 'spacer' }),
      ch.kind === 'repertoire' ? gapsBtn : '',
      ch.kind !== 'game' ? lessonBtn : '',
      menu([
        { label: 'Export chapter as PGN', onclick: () => download(`${ch.name.replace(/[^\w.-]+/g, '_')}.pgn`, board.dirty ? toPgn(headers, board.root) : ch.pgn, 'application/x-chess-pgn') },
        { label: 'Delete chapter…', danger: true, onclick: async () => {
          const bundled = ch.id.startsWith('b-');
          if (!confirm(`Delete "${ch.name}"?${bundled ? ' It is one of the bundled chapters; Settings > Reload bundled files brings it back.' : ''}`)) return;
          await deleteChapter(ch.id);
          board.dirty = false;
          await syncSrsFromChapters();
          back();
        } },
      ])));
    const host = h('div');
    root.append(host);
    board = new StudyBoard(host, {
      root: tree, headers, title: ch.name, orientation: ch.orientation, startNode: start,
      editable: ch.kind !== 'game',
      chapterId: ch.id,
      onTransposition: (e, fen) => openChapter(e.id, fen, () => openChapter(ch.id, fen, back)),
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
    if (board.isNarrow()) board.setPanel('moves'); // results appear under the move list
    // Replies covered by another chapter of the same colour are not gaps.
    const idx = await repertoireIndex(ch.orientation);
    await showGaps({
      el, btn, tree: board.root, color: ch.orientation, scope: "this chapter's lines",
      coveredElsewhere: (node, uci) => !!idx.get(fenKey(node.fen))?.moves.has(uci),
      onPick: (g) => {
        board.gotoPath(pathTo(g.node).slice(1).map((n) => n.uci));
        if (board.isNarrow()) board.setPanel('book'); else board.setExplorer(true);
      },
    });
  }

  // Gaps across every chapter of one colour; a tap opens the chapter that holds the position.
  async function runGapsAll(color, el, btn) {
    const idx = await repertoireIndex(color);
    await showGaps({
      el, btn, tree: await mergedRepertoire(color), color, scope: `your whole ${color === 'white' ? 'White' : 'Black'} repertoire`,
      onPick: async (g) => {
        const e = idx.get(fenKey(g.node.fen));
        if (!e) return toast('Position not found in a chapter');
        await setSetting('explorerOn', true);
        openChapter(e.chapterId, g.node.fen);
      },
    });
  }

  async function showGaps(args) {
    const { el, btn, tree, color, scope, coveredElsewhere, onPick } = args;
    const opts = await explorerOptions();
    const source = args.source || dataSource(await getSetting('explorerSource', 'masters'), opts.token);
    const label = source === 'lichess' ? `club players rated ${levelText(opts.ratings)}` : SOURCES.find((s) => s.id === source)?.label || source;
    const status = h('div', { class: 'muted small' }, `Checking positions against ${label}…`);
    clear(el).append(h('div', { class: 'card compact gaps' }, h('b', {}, 'Repertoire gaps'), status));
    btn.disabled = true;
    let result;
    try {
      let checked = 0;
      const onWait = () => { status.textContent = `Lichess is limiting requests; waiting a minute before carrying on (${checked} checked)…`; };
      result = await findGaps(tree, color, (fen) => explore(source, fen, { ...opts, retryWait: 60000, onWait }), {
        coveredElsewhere,
        onProgress: (n) => { checked = n; status.textContent = `Checking positions against ${label}… ${n}`; },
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
      h('div', { class: 'small' }, `Along ${scope}, about ${Math.round(result.coverage * 100)}% of games stay inside your ${color === 'white' ? 'White' : 'Black'} repertoire.`));
    if (!result.gaps.length) box.append(h('div', { class: 'muted small' }, 'No popular replies are missing. Nice.'));
    for (const g of result.gaps.slice(0, 20)) {
      box.append(h('div', { class: 'gap', onclick: () => onPick(g) },
        h('span', { class: 'gap-line' }, lineText(g.node), ' ', h('b', {}, moveLabel(g.node, g.san))),
        h('span', { class: 'muted small' }, `${Math.round(g.share * 100)}% here · ${(g.importance * 100).toFixed(1)}% of games`)));
    }
    if (result.gaps.length) box.append(h('div', { class: 'muted small' }, 'Tap a gap to go there; the explorer shows the reply. Play it, add your answer, then Save changes.'));
    // Club players and masters leave different holes: offer the other database.
    const other = source === 'lichess' ? 'masters' : 'lichess';
    box.append(h('button', { class: 'btn small', onclick: () => {
      if (other === 'lichess' && !opts.token) return toast('Club statistics need a free Lichess token (Settings > Opening explorer)', 5000);
      showGaps({ ...args, source: other });
    } }, other === 'lichess' ? 'Check at club level' : 'Check against masters'));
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

  if (params.section) {
    showSection(params.section);
  } else if (params.freePgn) {
    const tree = parseGame(params.freePgn).root;
    let end = tree;
    while (end.children.length) end = end.children[0];
    openExplore(tree, end);
  } else if (params.chapter) openChapter(params.chapter, params.fen);
  else showList();

  return { canLeave, destroy() { if (board) board.destroy(); } };
}

export { toPgn };
