// Study tab: the Opening Map (sections with everything you have in each), chapter lists by
// set, and the study board.
import { h, clear, toast, pickFile, download, menu, resultMark } from '../ui.js';
import { chaptersBySet, getChapter, deleteChapter, getSetting, setSetting, allChapters } from '../db.js';
import { parseGame, toPgn, walkTree, fenKey, mainline } from '../pgn.js';
import { importPgnText, saveChapterTree, repertoireIndex, createChapter, addLineToChapter, readPosition, mergedRepertoire } from '../repertoire.js';
import { syncSrsFromChapters } from '../srs.js';
import { StudyBoard, pathTo } from '../board.js';
import { openPositionEditor } from '../positionEditor.js';
import { findGaps } from '../gaps.js';
import { explore, SOURCES, dataSource } from '../explorer.js';
import { explorerOptions, levelText } from '../explorerPanel.js';
import { GROUPS, SECTIONS, section, ancestors, children, sectionsOnLine, sectionFen, displayName, movesParts, sectionsByMoves } from '../openingMap.js';
import { Chessground } from '../chessboard.js';
import { loadSectionIndex } from '../sectionIndex.js';
import { loadGuides, linesInSection } from '../guides.js';
import { isLearned, loadLines } from '../course.js';
import { bySide, loadFavorites } from '../favorites.js';
import { favoritesPage, starButton, starred } from './favorites.js';
import { loadBook } from '../book.js';
import { loadOpenings } from '../openings.js';
import { linesCard } from './lines.js';
import { recallView } from './recall.js';
import { loadBranches } from '../branches.js';
import { bookContents, BookPage } from './book.js';
import { sideTag, sidesOf } from '../side.js';
import { guideList, guidePage, guideRow, GuidePlayer } from './guide.js';

const SETS = [
  { id: 'map', label: 'Map' },
  { id: 'book', label: 'All openings' },
  { id: 'guides', label: 'Guides' },
  { id: 'white', label: 'White' },
  { id: 'black', label: 'Black' },
  { id: 'plans', label: 'Ideas' },
  { id: 'fundamentals', label: 'Main lines' },
];
const SET_HELP = {
  white: 'Your White repertoire. Drilled in the Drill tab.',
  black: 'Your Black repertoire. Drilled in the Drill tab.',
  plans: 'Plans, ideas and annotated games: play them through as lessons.',
  fundamentals: 'Main lines and key ideas of the common openings, for understanding (not drilled).',
};

// Sections in map order: each group's top-level sections, each followed by its sub-sections.
function mapOrder(groupId) {
  const out = [];
  const add = (s, depth) => { out.push({ s, depth }); for (const c of children(s.id)) add(c, depth + 1); };
  for (const s of SECTIONS.filter((x) => x.group === groupId && !x.parent)) add(s, 0);
  return out;
}

const fill = (el, ...kids) => { el.append(...kids); return el; };

export function studyView(root, params, navigate) {
  let board = null;
  // Screens load before they show: one that is ready after you went elsewhere must not cover it.
  let turn = 0;
  const opening = () => { const mine = ++turn; return () => mine === turn; };
  let saved = null;
  try { saved = sessionStorage.getItem('studySet'); } catch (e) { /* storage blocked */ }
  const state = { set: params.set || (SETS.some((s) => s.id === saved) ? saved : 'map'), back: null };
  const remember = (set) => { try { sessionStorage.setItem('studySet', set); } catch (e) { /* storage blocked */ } };

  // Four pages in one row; your own chapters are one of them, with a second row for its parts.
  const tab = (id, label, on) => h('button', { class: `chip ${on ? 'active' : ''}`, onclick: () => { state.set = id; remember(id); showList(); } }, label);
  const isOwn = () => !!SET_HELP[state.set];
  function setChips() {
    return h('div', { class: 'chips page-tabs' }, ...SETS.filter((s) => !SET_HELP[s.id]).map((s) => tab(s.id, s.label, state.set === s.id)), tab(isOwn() ? state.set : 'white', 'My lines', isOwn()));
  }
  const ownChips = () => h('div', { class: 'chips' }, ...SETS.filter((s) => SET_HELP[s.id]).map((s) => tab(s.id, s.label, state.set === s.id)));

  // Plain-word badges: emoji render differently on every device (or not at all).
  function badges(t, { compact = false } = {}) {
    const b = [];
    if (t.white) b.push(sideTag('white', `White ${t.white}`, 'Chapters in which you play White'));
    if (t.black) b.push(sideTag('black', `Black ${t.black}`, 'Chapters in which you play Black'));
    if (t.plans + t.models) b.push(h('span', { class: 'sbadge', title: 'Plans, ideas and model games' }, `ideas ${t.plans + t.models}`));
    if (t.fundamentals && !compact) b.push(h('span', { class: 'sbadge', title: 'Main lines of the common openings' }, `main lines ${t.fundamentals}`));
    if (t.library + t.myGames) b.push(h('span', { class: 'sbadge', title: 'Library and your games' }, `games ${t.library + t.myGames}`));
    if (t.due) b.push(h('span', { class: 'sbadge due', title: 'Drill positions due' }, `${t.due} due`));
    return h('span', { class: 'sbadges' }, ...b);
  }

  // ---- All openings (the book's tables) -------------------------------------------------------

  const bookView = {};
  const guideView = {};
  // Which side you play an opening from, for the screens that show one.
  const sideFinder = async () => { const [idx, guides] = [await loadSectionIndex(), await guidesOrNone()]; return (id) => (section(id) ? sidesOf(id, idx.total(id), guides) : []); };
  async function showBook() {
    turn++;
    const bar = h('div', { class: 'toolbar' }, setChips());
    clear(root).append(bar);
    let content;
    try {
      content = bookContents(await loadBook(), { open: (id, line) => showBookPage(id, { line }), view: bookView, sides: await sideFinder() });
    } catch (e) { content = h('div', { class: 'empty' }, e.message); }
    if (bar.isConnected) root.append(content); // still on this screen
  }

  // One opening's table. `back` is where its Back button leads: the list of openings, or the
  // section page it was opened from.
  async function showBookPage(id, { line, ply, back = showList } = {}) {
    const still = opening();
    const from = root.firstChild;
    let book;
    try { book = await loadBook(); } catch (e) { toast(e.message); return; }
    const names = await loadOpenings();
    const guide = (await guidesOrNone()).find((g) => g.section === id);
    const sides = (await sideFinder())(id);
    const fav = (await loadFavorites()).includes(id);
    if (from && !from.isConnected) return; // moved on while it was loading
    if (board) board.destroy();
    const host = h('div');
    if (!still()) return;
    clear(root).append(h('div', { class: 'toolbar' },
      h('button', { class: 'btn small', 'data-back': true, onclick: () => back() }, back === showList ? '‹ All openings' : '‹ Back'),
      h('div', { class: 'spacer' }),
      section(id) ? starButton(id, fav, (on) => starred(id, on, root.firstChild)) : '',
      guide ? h('button', { class: 'btn small', onclick: () => showGuide(guide, () => showBookPage(id, { line: page.line, ply: page.ply, back })) }, 'Walk through') : ''), host);
    window.scrollTo(0, 0);
    const page = board = new BookPage(host, book, id, { line, ply, names, sides, actions: {
      open: (other) => showBookPage(other, { back }),
      explore: (l, at) => openExplore(parseGame(`${l.sans.slice(0, at).join(' ')} *`).root, 'end', () => showBookPage(id, { line: l, ply: at, back })),
    } });
  }

  // ---- Guides ------------------------------------------------------------------------------

  // The map and section pages work without the guides, so a failed load only hides them there.
  const guidesOrNone = () => loadGuides().catch(() => []);

  async function showGuides() {
    turn++;
    clear(root).append(h('div', { class: 'toolbar' }, setChips()));
    try {
      const list = guideList(await loadGuides(), { open: (g) => showGuide(g), play: (g, line) => playGuide(g, line, undefined, showGuides), view: guideView });
      if (state.set === 'guides') root.append(list);
    } catch (e) { root.append(h('div', { class: 'empty' }, e.message)); }
  }

  // Learn the lines of a guide: the one given, or the first that isn't learned yet.
  async function drillGuide(guide, only) {
    try {
      const { lines } = await loadLines();
      const side = [...lines.values()].flat().filter((l) => l.side === guide.side);
      const own = side.filter((l) => l.guide === guide.id);
      if (!own.length) { toast('This guide is for reading: your repertoire plays another opening here.', 5000); return; }
      const line = only ? [...own, ...side].find((l) => contains(l, only)) : own.find((l) => !isLearned(l)) || own[0];
      if (!line) { toast('Your chapters play another move early in this line, so it has no lesson.', 5000); return; }
      navigate('drill', { line: line.id, back: 'study', backTo: { guide: guide.id } });
    } catch (e) { toast(e.message, 5000); }
  }
  // A short line can be the start of a longer one, which then teaches it; and lessons leave out a
  // last move by the opponent.
  const contains = (l, line) => line.steps.slice(1).every((s, i, all) => l.sans[i] === s.san || (i === l.sans.length && i === all.length - 1));

  function showGuide(guide, back = showList) {
    turn++;
    if (board) { board.destroy(); board = null; }
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: () => back() }, '‹ Back')),
      guidePage(guide, { play: (g, line, ply) => playGuide(g, line, ply, () => showGuide(guide, back)), drill: (line) => drillGuide(guide, line) }));
    window.scrollTo(0, 0);
  }

  function playGuide(guide, line, ply, back) {
    turn++;
    if (board) board.destroy();
    const host = h('div');
    clear(root).append(h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: () => back() }, '‹ Back'), h('span', { class: 'muted small' }, guide.name), sideTag(guide.side)), host);
    window.scrollTo(0, 0);
    const player = board = new GuidePlayer(host, guide, line, ply, {
      exit: () => back(),
      drill: (line) => drillGuide(guide, line),
      analyse: (tree) => openExplore(tree, 'end', () => playGuide(guide, player.line, player.ply, back)),
    });
  }

  // ---- Map ---------------------------------------------------------------------------------

  // The defining moves, with the move that makes this opening highlighted.
  function movesLine(sec, { full = false } = {}) {
    const parts = movesParts(sec);
    const shown = full ? parts : parts.filter((p) => p.part !== 'parent');
    return h('span', { class: 'moves-line' }, !full && shown.length < parts.length ? h('span', { class: 'ml-parent' }, '… ') : '',
      ...shown.flatMap((p, i) => [i ? ' ' : '', h('span', { class: `ml-${p.part}` }, p.text)]));
  }

  // Which sub-variations are unfolded: what the player chose, else the ones with their own
  // repertoire in them.
  const OPEN_KEY = 'mapOpen';
  const readOpen = () => { try { return JSON.parse(localStorage.getItem(OPEN_KEY) || '{}'); } catch (e) { return {}; } };
  const writeOpen = (o) => { try { localStorage.setItem(OPEN_KEY, JSON.stringify(o)); } catch (e) { /* storage blocked */ } };
  const FILTERS = [['all', 'All'], ['white', 'As White'], ['black', 'As Black'], ['due', 'Due'], ['core', 'Core']];

  async function showMap() {
    const still = opening();
    const idx = await loadSectionIndex();
    const guides = await guidesOrNone();
    const focus = await loadFavorites();
    if (!still()) return;
    let filter = 'all';
    try { filter = sessionStorage.getItem('mapFilter') || 'all'; } catch (e) { /* storage blocked */ }
    const opened = readOpen();
    if (!FILTERS.some(([id]) => id === filter)) filter = 'all';
    const search = h('input', { class: 'input', type: 'search', placeholder: 'Name or e4 c5', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' });
    const groupsEl = h('div', { class: 'map-groups' });
    const filterEl = h('div', { class: 'chips map-filters' });
    const has = (t) => t.white + t.black + t.plans + t.models + t.fundamentals + t.library + t.myGames > 0;
    const passes = (sec) => {
      const t = idx.total(sec.id);
      if (filter === 'white' || filter === 'black') return t[filter] > 0;
      if (filter === 'due') return t.due > 0;
      if (filter === 'core') return !!sec.core || SECTIONS.some((x) => x.core && ancestors(x.id).some((a) => a.id === sec.id));
      return true;
    };
    const isOpen = (sec) => (sec.id in opened ? opened[sec.id] : idx.total(sec.id).white + idx.total(sec.id).black > 0 || focus.some((f) => f === sec.id || ancestors(f).some((a) => a.id === sec.id)));

    const renderFilters = () => clear(filterEl).append(...FILTERS.map(([id, label]) => h('button', {
      class: `chip small ${filter === id ? 'active' : ''}`,
      onclick: () => { filter = id; try { sessionStorage.setItem('mapFilter', id); } catch (e) { /* storage blocked */ } renderFilters(); render(); },
    }, label)));

    // A star was tapped: the cards above change, and the list stays where it is under your finger.
    const changed = async (id, on, row) => {
      focus.splice(0, Infinity, ...await loadFavorites());
      if (!row.isConnected) return;
      const top = row.getBoundingClientRect().top;
      drawMine();
      window.scrollBy(0, row.getBoundingClientRect().top - top);
      await starred(id, on, row, () => showMap());
    };
    const render = () => {
      const q = search.value.trim().toLowerCase();
      const byMoves = q ? sectionsByMoves(search.value) : null;
      const matches = (sec) => (byMoves ? byMoves.has(sec.id) : `${sec.name} ${sec.eco}`.toLowerCase().includes(q));
      // With a search or a filter, show the matches and the openings above them.
      const narrowed = !!q || filter !== 'all';
      const visible = new Set();
      if (narrowed) {
        for (const sec of SECTIONS) if ((!q || matches(sec)) && passes(sec)) { visible.add(sec.id); for (const a of ancestors(sec.id)) visible.add(a.id); }
      }
      clear(groupsEl);
      for (const g of GROUPS) {
        const det = h('details', { class: 'map-group', id: `group-${g.id}`, open: true },
          h('summary', {}, h('span', { class: 'mg-name' }, g.name), h('span', { class: 'muted small' }, g.eco)));
        let any = false;
        const add = (sec, depth) => {
          if (narrowed && !visible.has(sec.id)) return;
          any = true;
          const t = idx.total(sec.id);
          const kids = children(sec.id).filter((c) => !narrowed || visible.has(c.id));
          const open = narrowed || isOpen(sec);
          const hit = q && matches(sec);
          const toggle = kids.length ? h('button', {
            class: 'mr-toggle', 'aria-expanded': String(open), title: open ? 'Hide variations' : 'Show variations',
            onclick: (e) => { e.stopPropagation(); if (narrowed) return; opened[sec.id] = !open; writeOpen(opened); render(); },
          }, open ? '▾' : '▸') : h('span', { class: 'mr-toggle none' });
          const row = h('div', { class: `map-row d${Math.min(depth, 3)} ${has(t) ? '' : 'unused'} ${hit ? 'hit' : ''}`, onclick: () => showSection(sec.id) },
            toggle,
            h('span', { class: 'mr-name' }, displayName(sec),
              kids.length && !open ? h('span', { class: 'mr-kids muted' }, ` · ${kids.length} variation${kids.length > 1 ? 's' : ''}`) : ''),
            h('span', { class: 'mr-eco muted' }, sec.eco.split(',')[0]),
            h('div', { class: 'mr-sub' }, movesLine(sec, { full: depth === 0 }), linesInSection(guides, sec.id).length ? h('span', { class: 'sbadge' }, 'guide') : '', badges(t, { compact: true })),
            starButton(sec.id, focus.includes(sec.id), (on) => changed(sec.id, on, row)));
          det.append(row);
          if (open) for (const c of kids) add(c, depth + 1);
        };
        for (const sec of SECTIONS.filter((x) => x.group === g.id && !x.parent)) add(sec, 0);
        if (any) groupsEl.append(det);
      }
      if (!groupsEl.children.length) {
        groupsEl.append(h('div', { class: 'empty' }, byMoves ? 'Those moves don’t reach an opening on the map yet.' : filter === 'due' && !q ? 'Nothing due. Nice work.' : 'No opening matches.'));
      }
    };
    // The openings you are learning step aside while you search.
    search.addEventListener('input', () => { render(); mineEl.toggleAttribute('hidden', !!search.value.trim()); });
    renderFilters();
    render();

    const mineEl = h('section', { 'aria-label': 'My openings' });
    const drawMine = () => {
      const mine = bySide(focus, idx, guides).flatMap((g) => g.ids).map(section);
      const focusCards = mine.map((s) => {
        const t = idx.total(s.id);
        return h('div', { class: 'focus-card', onclick: () => showSection(s.id) },
          h('div', { class: 'fc-side' }, ...sidesOf(s.id, t, guides).map((side) => sideTag(side))),
          h('div', { class: 'fc-name' }, displayName(s)),
          t.cards ? h('div', { class: 'small' }, `${t.learned} of ${t.cards} moves learned`) : h('div', { class: 'small' }, 'Not in your plan'),
          t.cards ? h('button', { class: `btn small ${t.due ? 'accent' : ''}`, onclick: (e) => { e.stopPropagation(); navigate('drill', { section: s.id }); } }, t.due ? `Review ${t.due}` : 'Learn')
            : h('button', { class: 'btn small', onclick: (e) => { e.stopPropagation(); showSection(s.id); } }, 'Open'));
      });
      clear(mineEl).append(
        h('div', { class: 'my-head' }, h('h2', {}, 'My openings'), h('button', { class: 'btn small', onclick: showFavorites }, 'Edit')),
        focusCards.length ? h('div', { class: 'focus-row' }, ...focusCards) : h('p', { class: 'muted my-none' }, 'Tap the star beside an opening to keep it here.'));
    };
    drawMine();

    // Jump straight to a family of openings.
    const jump = h('div', { class: 'map-jump' }, ...GROUPS.map((g) => h('button', {
      class: 'chip small', onclick: () => {
        const el = document.getElementById(`group-${g.id}`);
        if (el) { el.open = true; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      },
    }, g.short)));

    clear(root).append(
      h('div', { class: 'toolbar' }, setChips()),
      h('div', { class: 'toolbar map-search' }, search,
        h('button', { class: 'btn small', onclick: () => showRecall() }, 'Test my memory'),
        h('button', { class: 'btn small', onclick: () => openExplore() }, 'Free board'),
        menu([
          { label: 'Unfold all variations', onclick: () => { for (const x of SECTIONS) if (children(x.id).length) opened[x.id] = true; writeOpen(opened); render(); } },
          { label: 'Fold all variations', onclick: () => { for (const x of SECTIONS) if (children(x.id).length) opened[x.id] = false; writeOpen(opened); render(); } },
          { label: 'Find gaps in all White chapters', onclick: () => runGapsAll('white', gapsEl, { disabled: false }) },
          { label: 'Find gaps in all Black chapters', onclick: () => runGapsAll('black', gapsEl, { disabled: false }) },
        ])),
      gapsEl,
      mineEl,
      filterEl,
      jump,
      groupsEl,
      idx.unplaced.length ? h('div', { class: 'card compact' }, h('b', {}, 'Not on the map yet'),
        h('div', { class: 'muted small' }, 'These chapters start from positions the map does not cover.'),
        ...idx.unplaced.map((c) => h('div', { class: 'row slim', onclick: () => openChapter(c.id, null, showMap) }, h('span', { class: 'row-title' }, c.name)))) : '',
      h('p', { class: 'muted small pad' }, 'The highlighted move is the one that defines each opening. White and Black: your chapters for that side · ideas: plans and model games · games: library and your own games. Everything you add is placed on the map by its moves.'),
    );
  }
  const gapsEl = h('div');

  async function showFavorites() {
    const still = opening();
    const [idx, guides] = [await loadSectionIndex(), await guidesOrNone()];
    if (still()) await favoritesPage(root, { idx, guides, back: showMap });
  }

  // ---- Section page --------------------------------------------------------------------------

  // Asks for lines of yours from memory: those of an opening, or a whole side.
  async function showRecall({ side = 'white', ids = null, from = 0 } = {}, title = '', back = showList) {
    const still = opening();
    const [{ lines }, openings, record] = await Promise.all([loadLines(), loadBranches().catch(() => null), getSetting('mapRecall', {})]);
    if (!still()) return;
    if (board) { board.destroy(); board = null; }
    recallView(root, { lines: [...lines.values()].flat(), openings, record, of: { side, ids, from }, title, back });
  }

  // Your lines in an opening and its variations, one card for each side you play it from.
  async function lineCards(id) {
    const [{ lines }, openings] = await Promise.all([loadLines(), loadBranches().catch(() => null)]);
    const s = section(id);
    const start = parseGame(`${s.moves} *`).root;
    const sans = mainline(start).slice(1).map((n) => n.san);
    const inside = (l) => (section(l.section) ? l.section === id || ancestors(l.section).some((a) => a.id === id) : sans.every((m, i) => l.sans[i] === m));
    const mine = [...lines.values()].flat().filter(inside);
    return ['white', 'black'].map((side) => {
      const some = mine.filter((l) => l.side === side);
      if (!some.length) return '';
      const back = () => showSection(id);
      return linesCard({ lines: some, side, openings, title: `Your lines as ${side === 'white' ? 'White' : 'Black'}`, place: `${id} ${side}`, go: {
        test: (stop) => showRecall({ side, ids: new Set(stop.lines.map((l) => l.id)), from: stop.sans.length }, displayName(s), back),
        explore: (moves) => openExplore(parseGame(`${moves.join(' ')} *`).root, 'end', back),
        learn: (line) => navigate('drill', { line: line.id, back: 'study', backTo: { section: id } }),
      } });
    });
  }

  async function showSection(id) {
    const still = opening();
    if (board) { board.destroy(); board = null; }
    const s = section(id);
    if (!s) return showList();
    const idx = await loadSectionIndex();
    const focus = await loadFavorites();
    const t = idx.total(id);
    const guides = await guidesOrNone();
    const guided = linesInSection(guides, id);
    const sides = sidesOf(id, t, guides);
    const lineList = await lineCards(id);
    if (!still()) return;
    const guide = guided.map((x) => x.guide).find((g) => g.section === id);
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
      resultMark(g.score), h('div', { class: 'row-main' }, h('div', { class: 'row-title' }, `${g.white} – ${g.black}`),
        h('div', { class: 'row-sub' }, `${g.myColor} · ${g.timeClass || ''}`)),
      h('span', { class: 'chev' }, '›')));

    const top = h('div', { class: 'section-top' });
    const star = starButton(id, focus.includes(id), (on) => starred(id, on, top, back), { label: true });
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
      h('div', { class: 'toolbar section-bar' },
        h('button', { class: 'btn small', 'data-back': true, onclick: () => { state.set = 'map'; remember('map'); showList(); } }, '‹ Map'),
        h('div', { class: 'spacer' }),
        star,
        guide ? h('button', { class: 'btn small', onclick: () => showGuide(guide, back) }, 'Walk through') : '',
        h('button', { class: 'btn small', title: 'This opening’s lines in chess notation', onclick: () => showBookPage(id, { back }) }, 'Table'),
        h('button', { class: 'btn small', onclick: () => openExplore(parseGame(`${s.moves} *`).root, 'end', back) }, 'Explore'),
        t.cards ? h('button', { class: 'btn small accent', onclick: () => navigate('drill', { section: id }) }, t.due ? `Review (${t.due} due)` : 'Learn lines') : '',
        menu([
          newHere('white', 'New White chapter here…'),
          newHere('black', 'New Black chapter here…'),
          newHere('plans', 'New plan or notes here…'),
        ])),
      h('div', { class: 'crumbs muted small' },
        h('a', { href: '#', onclick: (e) => { e.preventDefault(); state.set = 'map'; showList(); } }, group.name),
        ...ancestors(id).flatMap((a) => [' › ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); showSection(a.id); } }, displayName(a))])),
      fill(top,
        miniBoard(s, sides),
        h('div', { class: 'section-head' },
          h('h2', {}, displayName(s)),
          sides.length ? h('div', { class: 'side-tags' }, ...sides.map((side) => sideTag(side))) : '',
          h('div', { class: 'muted small' }, `ECO ${s.eco}${s.core ? ' · a core opening' : ''}`),
          h('div', { class: 'section-moves' }, movesLine(s, { full: true })),
          badges(t))),
      h('p', { class: 'section-idea' }, s.idea),
      ...lineList,
      subs.length ? h('div', { class: 'sub-sections' }, h('div', { class: 'muted small sub-title' }, 'Variations'), ...subs.map((c) => h('button', { class: 'sub-chip', onclick: () => showSection(c.id) },
        h('span', { class: 'sc-name' }, displayName(c)), h('span', { class: 'sc-moves' }, movesLine(c)), badges(idx.total(c.id), { compact: true })))) : '',
      siblingNav(s),
      block('Walkthroughs', guide ? [] : guided.map(({ guide: g, line }) => guideRow(line.name, `As ${g.side === 'white' ? 'White' : 'Black'}: ${line.summary}`, () => playGuide(g, line, undefined, back)))),
      block('Your White repertoire', chapterRows('white')),
      block('Your Black repertoire', chapterRows('black')),
      block('Plans and ideas', chapterRows('plans')),
      block('Model and annotated games', chapterRows('models')),
      block('Main lines', chapterRows('fundamentals')),
      block('Library games', library, h('span', { class: 'muted small' }, `${gather('library').length}`)),
      block('Your games', mine, h('span', { class: 'muted small' }, `${gather('myGames').length}`)),
      t.white + t.black + t.plans + t.models + t.fundamentals + t.library + t.myGames + guided.length ? '' : h('div', { class: 'empty' },
        'Nothing here yet. Tap Explore to look at the position with the explorer, then save moves into a new chapter from the ⋯ menu.'),
    );
  }

  // A small picture of the opening position, from the side you play it (taps open Explore).
  function miniBoard(s, sides) {
    const host = h('div', { class: 'mini-board', title: 'Explore this position' });
    const orientation = sides[0] === 'black' ? 'black' : 'white';
    const sans = parseGame(`${s.moves} *`).root;
    let last = sans; while (last.children.length) last = last.children[0];
    queueMicrotask(() => {
      if (!host.isConnected) return;
      Chessground(host, { fen: sectionFen(s.id), orientation, viewOnly: true, coordinates: false,
        lastMove: last.uci ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined });
    });
    host.addEventListener('click', () => openExplore(parseGame(`${s.moves} *`).root, 'end', () => showSection(s.id)));
    return host;
  }

  // Previous and next opening at the same level, so you can browse without going back.
  function siblingNav(s) {
    const sibs = s.parent ? children(s.parent) : SECTIONS.filter((x) => x.group === s.group && !x.parent);
    const i = sibs.findIndex((x) => x.id === s.id);
    const prev = sibs[i - 1];
    const next = sibs[i + 1];
    if (!prev && !next) return '';
    return h('div', { class: 'sibling-nav' },
      prev ? h('button', { class: 'btn small', onclick: () => showSection(prev.id) }, `‹ ${displayName(prev)}`) : h('span'),
      next ? h('button', { class: 'btn small', onclick: () => showSection(next.id) }, `${displayName(next)} ›`) : h('span'));
  }

  // ---- Lists by set ---------------------------------------------------------------------------

  async function showList() {
    if (board) { board.destroy(); board = null; }
    if (state.set === 'map') return showMap();
    if (state.set === 'book') return showBook();
    if (state.set === 'guides') return showGuides();
    const still = opening();
    clear(root);
    const idx = await loadSectionIndex();
    const chapters = await chaptersBySet(state.set);
    if (!still()) return;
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
      h('div', { class: 'toolbar' }, setChips()),
      h('div', { class: 'toolbar' }, ownChips()),
      h('div', { class: 'toolbar own-bar' }, h('div', { class: 'muted small' }, SET_HELP[state.set]),
        h('button', { class: 'btn small', onclick: () => newChapterForm(list) }, 'New chapter'),
        menu([
          { label: `Find gaps in all ${colour} chapters`, hidden: state.set !== 'white' && state.set !== 'black', onclick: () => { if (!running.disabled) runGapsAll(state.set, gapsEl, running); } },
          { label: 'Import your own lines…', hidden: !['white', 'black'].includes(state.set), onclick: () => navigate('import', { back: 'study', backTo: { set: state.set } }) },
          { label: 'Import PGN…', hidden: ['white', 'black'].includes(state.set), onclick: importChapters },
          { label: `Export ${SETS.find((s) => s.id === state.set).label} chapters as PGN`, onclick: exportSet },
        ])),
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
      toast(`Imported ${n} ${n === 1 ? 'chapter' : 'chapters'}${added ? `, ${added} new drill positions` : ''}`);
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
    turn++;
    if (board) board.destroy();
    clear(root);
    if (startNode === 'end') startNode = mainline(tree).at(-1);
    const panel = h('div');
    root.append(h('div', { class: 'toolbar' },
      h('button', { class: 'btn small', 'data-back': true, onclick: () => back() }, '‹ Back'),
      h('div', { class: 'spacer' }),
      h('button', { class: 'btn small accent', onclick: () => saveToChapterPanel(panel) }, 'Save to chapter…'),
      menu([
        { label: 'Set up a position…', onclick: () => openSetup(board.node.fen) },
        { label: 'Paste FEN or PGN…', onclick: () => pastePanel(panel) },
      ])), panel);
    const host = h('div');
    root.append(host);
    board = new StudyBoard(host, {
      root: tree, startNode, title: 'Free board: move pieces to explore, then save the moves into a chapter', branches: 'explore',
      onTransposition: (e, fen) => openChapter(e.id, fen, () => openExplore(tree, startNode, back)),
    });
  }

  function openSetup(fen) {
    turn++;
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
    if (!board || !panel.isConnected) return; // you left the board meanwhile
    const sets = SETS.filter((x) => !['map', 'book', 'guides'].includes(x.id));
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
    const still = opening();
    const ch = await getChapter(id);
    if (!still()) return;
    if (!ch) { toast('Chapter not found'); return showList(); }
    if (board) board.destroy();
    clear(root);
    const { headers, root: tree } = parseGame(ch.pgn);
    let start = null;
    if (startFen) walkTree(tree, (n) => { if (!start && fenKey(n.fen) === fenKey(startFen)) start = n; });
    const gapsEl = h('div');
    const gapsBtn = h('button', { class: 'btn small', onclick: () => runGaps(ch, gapsEl, gapsBtn) }, 'Find gaps');
    const lessonBtn = h('button', { class: 'btn small', onclick: () => navigate('drill', { lessonChapter: ch.id }) }, 'Play through');
    root.append(h('div', { class: 'toolbar' },
      h('button', { class: 'btn small', 'data-back': true, onclick: () => { if (canLeave()) back(); } }, '‹ Back'),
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
      branches: ch.kind === 'game' ? null : 'chapter',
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

  if (params.guide) {
    loadGuides().then((guides) => showGuide(guides.find((g) => g.id === params.guide), params.back ? () => navigate(params.back) : showList))
      .catch((e) => { toast(e.message); showList(); });
  } else if (params.section) {
    showSection(params.section);
  } else if (params.freePgn) {
    const tree = parseGame(params.freePgn).root;
    let end = tree;
    while (end.children.length) end = end.children[0];
    openExplore(tree, end);
  } else if (params.chapter) openChapter(params.chapter, params.fen);
  else showList();

  return { canLeave, destroy() { turn++; if (board) board.destroy(); } };
}

export { toPgn };
