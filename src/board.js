// Reusable study board: chessground + move tree + notes + engine panel.
import { Chessground } from './chessboard.js';
import { Chess } from 'chess.js';
import {
  makeNode, pathTo, nagText, mainline, parseGame, toPgn, treeFromMoves, START_FEN,
  deleteNode, promoteVariation, makeMainline, toggleNag, nagSymbol, MOVE_NAGS,
} from './pgn.js';
import { legalDests } from './srs.js';
import { engine } from './engine.js';
import { getSetting, setSetting } from './db.js';
import { isPromotion, pickPromotion } from './promotion.js';
import { ExplorerPanel, explorerOptions } from './explorerPanel.js';
import { peekExplorer, warmExplorer } from './explorer.js';
import { loadOpenings, openingAt } from './openings.js';
import { BranchPanel } from './branchPanel.js';
import { loadPositionIndex, alsoIn } from './positionIndex.js';
import { h, clear } from './ui.js';
import { ICONS } from './icons.js';

function turnColor(fen) { return fen.split(' ')[1] === 'w' ? 'white' : 'black'; }

// Position judgements, from White winning to Black winning.
const JUDGEMENTS = [18, 16, 14, 10, 13, 15, 17, 19];
const NAG_TITLES = {
  1: 'Good move', 2: 'Mistake', 3: 'Brilliant move', 4: 'Blunder', 5: 'Interesting move', 6: 'Dubious move',
  10: 'Equal', 13: 'Unclear', 14: 'White is slightly better', 15: 'Black is slightly better',
  16: 'White is better', 17: 'Black is better', 18: 'White is winning', 19: 'Black is winning',
};
const BRUSHES = ['green', 'red', 'blue', 'yellow'];
const UNDO_LIMIT = 100;

// Small popularity badge after an opponent move; rare replies (under 5%) are flagged.
function shareBadge(share) {
  if (share === null || share === undefined) return '';
  const pct = share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`;
  return h('sup', { class: `share ${share < 0.05 ? 'rare' : ''}`, title: 'How often this reply is played (explorer)' }, pct);
}

// Boards on screen, so the app can tell whether there are unsaved edits (it holds back
// updates while there are).
const liveBoards = new Set();
export function boardOpen() { return liveBoards.size > 0; }
export function hasUnsavedWork() { return [...liveBoards].some((b) => b.dirty); }

export class StudyBoard {
  // opts: {root, headers, title, orientation, startNode, editable, onSave, highlights: Map(nodeId -> cls), onNodeChange,
  // branches: 'explore' (first, with arrows on the board) or 'chapter' (after the notation)}
  constructor(container, opts) {
    this.opts = opts;
    this.root = opts.root;
    this.node = opts.startNode || this.root;
    this.dirty = false;
    this.history = [];
    this.drawMode = false;
    this.drawBrush = 'green';
    this.engineOn = false;
    this.engineLines = [];
    this.orientation = opts.orientation || 'white';
    this.el = h('div', { class: 'study' });
    liveBoards.add(this);
    clear(container).append(this.el);
    this.render();
    this.keyHandler = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (e.key === 'ArrowLeft') { this.prev(); e.preventDefault(); }
      if (e.key === 'ArrowRight') { this.next(); e.preventDefault(); }
      if (e.key === 'ArrowUp') { this.goto(this.root); e.preventDefault(); }
      if (e.key === 'ArrowDown') { this.goto(mainline(this.node).at(-1)); e.preventDefault(); }
      if (e.key === 'f') this.flip();
      if (e.key === 'z' && (e.ctrlKey || e.metaKey) && this.opts.editable) { this.undo(); e.preventDefault(); }
    };
    window.addEventListener('keydown', this.keyHandler);
    // Closing or reloading the page with unsaved edits asks first.
    this.unloadHandler = (e) => { if (this.dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', this.unloadHandler);
    loadOpenings().then((idx) => { this.openings = idx; this.renderOpening(); });
    // "Also in": other chapters with this position (opts.onTransposition opens one).
    if (opts.onTransposition) loadPositionIndex().then((idx) => { this.positions = idx; this.renderAlso(); });
    getSetting('explorerOn', true).then((on) => this.setExplorer(on));
  }

  // Popularity of the opponent's moves, shown in the notation while the explorer is on.
  // Uses only answers already fetched or saved (Find gaps fills them for a whole chapter).
  async refreshShares() {
    if (!this.explorerOn || this.destroyed || !this.explorer.dataSource()) return;
    const mine = (this.opts.orientation || 'white')[0];
    const fens = [];
    const stack = [this.root];
    while (stack.length) {
      const n = stack.pop();
      if (n.children.length && n.fen.split(' ')[1] !== mine) fens.push(n.fen);
      stack.push(...n.children);
    }
    const token = (this.sharesToken = Symbol('shares'));
    await warmExplorer(this.explorer.dataSource(), fens, await explorerOptions());
    if (this.sharesToken === token && !this.destroyed) this.renderTree();
  }

  shareOf(node) {
    if (!this.explorerOn || !this.explorer.dataSource() || !node.parent) return null;
    if (node.parent.fen.split(' ')[1] === (this.opts.orientation || 'white')[0]) return null;
    const data = peekExplorer(this.explorer.dataSource(), node.parent.fen);
    if (!data || !data.total) return null;
    const m = data.moves.find((x) => x.uci === node.uci);
    return m ? m.share : 0;
  }

  // Phones: the side column shows one panel at a time (Moves, Book, Edit) so the move list
  // sits right under the board. Wide screens show everything side by side and hide the tabs.
  panelTabs() {
    const panels = [['moves', 'Moves'], ...(this.branches ? [['branches', 'Branches']] : []), ['book', 'Book'], ...(this.opts.editable ? [['edit', 'Edit']] : [])];
    this.panelBtns = new Map();
    const bar = h('div', { class: 'panel-tabs', role: 'tablist' }, ...panels.map(([id, label]) => {
      const b = h('button', { class: 'panel-tab', role: 'tab', onclick: () => this.setPanel(id) }, label);
      this.panelBtns.set(id, b);
      return b;
    }));
    // The free board remembers its own: it opens on the branches, a chapter on its moves.
    const explore = this.opts.branches === 'explore';
    this.panelKey = explore ? 'explorePanel' : 'boardPanel';
    let saved = explore ? 'branches' : 'moves';
    try { saved = sessionStorage.getItem(this.panelKey) || saved; } catch (e) { /* storage blocked */ }
    queueMicrotask(() => this.setPanel(this.panelBtns.has(saved) ? saved : 'moves', { remember: false }));
    return bar;
  }

  setPanel(id, { remember = true } = {}) {
    this.panel = id;
    this.sideEl.dataset.panel = id;
    for (const [k, b] of this.panelBtns) { b.classList.toggle('active', k === id); b.setAttribute('aria-selected', String(k === id)); }
    if (remember) { try { sessionStorage.setItem(this.panelKey, id); } catch (e) { /* storage blocked */ } }
    this.drawShapes();
    // The Book panel is the explorer: opening it turns the explorer on.
    if (id === 'book' && !this.explorerOn) { setSetting('explorerOn', true); this.setExplorer(true); }
  }

  isNarrow() { return window.matchMedia('(max-width: 899px)').matches; }

  setExplorer(on) {
    this.explorerOn = on;
    this.bookBtn.classList.toggle('on', on);
    this.explorer.setVisible(on);
    if (on) this.explorer.show(this.node.fen);
    if (on) this.refreshShares(); else this.renderTree();
  }

  renderOpening() {
    if (!this.openings || this.destroyed) return;
    const o = openingAt(this.openings, pathTo(this.node));
    clear(this.openingEl);
    if (o) this.openingEl.append(h('b', {}, o.eco), ' ', o.name);
    else if (this.node.fen === START_FEN) this.openingEl.append('Starting position');
    this.openingEl.classList.toggle('inexact', !o?.exact);
  }

  renderAlso() {
    if (!this.positions || this.destroyed) return;
    const path = pathTo(this.node).slice(1).map((n) => n.uci).join(' ');
    const list = alsoIn(this.positions, this.node.fen, path, this.opts.chapterId)
      .sort((a, b) => Number(b.transposition) - Number(a.transposition));
    clear(this.alsoEl);
    this.alsoEl.classList.toggle('hidden', !list.length);
    if (!list.length) return;
    const chip = (e) => h('button', {
      class: `also-chip ${e.transposition ? 'transposed' : ''}`,
      title: e.transposition ? 'Same position, reached by a different move order' : 'Same position, same moves',
      onclick: () => { if (!this.dirty || confirm('Leave without saving your changes?')) { this.dirty = false; this.opts.onTransposition(e, this.node.fen); } },
    }, e.transposition ? '⇄ ' : '', e.name);
    const shown = this.alsoOpen ? list : list.slice(0, 3);
    this.alsoEl.append(h('span', { class: 'muted small' }, 'Also in '), ...shown.map(chip),
      list.length > shown.length ? h('button', { class: 'also-chip more', onclick: () => { this.alsoOpen = true; this.renderAlso(); } }, `+${list.length - shown.length}`) : '');
  }

  destroy() {
    this.destroyed = true;
    liveBoards.delete(this);
    this.engineToken = null;
    this.explorer.destroy();
    window.removeEventListener('keydown', this.keyHandler);
    window.removeEventListener('beforeunload', this.unloadHandler);
    engine.stop(this);
    if (this.cg) this.cg.destroy();
  }

  render() {
    const o = this.opts;
    this.boardEl = h('div', { class: 'cg-wrap-outer' }, h('div', { class: 'cg-board-host' }));
    this.evalBar = h('div', { class: 'evalbar' }, h('div', { class: 'evalfill' }));
    this.treeEl = h('div', { class: 'tree' });
    this.commentEl = h('div', { class: 'comment' });
    this.engineEl = h('div', { class: 'engine-panel hidden' });
    this.openingEl = h('div', { class: 'opening-name' });
    this.alsoEl = h('div', { class: 'also-in hidden' });
    // Coach card (game review): opts.coach(node) returns what to show for the current move.
    // It sits first in the side column, so on phones it is right under the board.
    this.coachEl = o.coach ? h('div', { class: 'coach' }) : null;
    if (o.coach) this.el.classList.add('has-coach');
    this.explorer = new ExplorerPanel({
      onMove: (u) => this.userMove(u.slice(0, 2), u.slice(2, 4), u[4]),
      inTree: (u) => this.node.children.some((c) => c.uci === u && !c.added),
      onChange: () => this.refreshShares(),
    });
    this.branches = o.branches ? new BranchPanel({
      arrows: o.branches === 'explore',
      onPlay: (sans) => this.playSans(sans),
      onGo: (ply) => this.goto(pathTo(this.node)[ply]),
      onChange: () => this.drawShapes(),
    }) : null;
    if (o.branches === 'explore') this.el.classList.add('exploring');
    this.saveBtn = h('button', { class: 'btn accent hidden', onclick: () => this.save() }, 'Save changes');
    this.editEl = o.editable ? h('div', { class: 'edit-bar' }) : null;
    const nav = h('div', { class: 'nav' },
      h('button', { class: 'btn icon', title: 'Start', 'aria-label': 'Start', onclick: () => this.goto(this.root), html: ICONS.first }),
      h('button', { class: 'btn icon', title: 'Back', 'aria-label': 'Back', onclick: () => this.prev(), html: ICONS.prev }),
      h('button', { class: 'btn icon', title: 'Forward', 'aria-label': 'Forward', onclick: () => this.next(), html: ICONS.next }),
      h('button', { class: 'btn icon', title: 'End of line', 'aria-label': 'End of line', onclick: () => this.goto(mainline(this.node).at(-1)), html: ICONS.last }),
      h('button', { class: 'btn icon', title: 'Flip board', 'aria-label': 'Flip board', onclick: () => this.flip(), html: ICONS.flip }),
      this.bookBtn = h('button', { class: 'btn', title: 'Opening explorer', onclick: () => {
        // On phones the Book button opens the Book panel; tapping it there turns the explorer off.
        if (this.isNarrow() && this.panel !== 'book') { this.setPanel('book'); return; }
        const on = !this.explorerOn;
        setSetting('explorerOn', on);
        this.setExplorer(on);
        if (!on && this.isNarrow()) this.setPanel('moves');
      } }, 'Book'),
      this.engineBtn = h('button', { class: 'btn', title: 'The computer’s view of this position (Stockfish 19)', onclick: () => this.toggleEngine() }, 'Engine'),
    );
    this.el.append(
      o.title ? h('div', { class: 'study-title' }, o.title) : '',
      this.openingEl,
      o.branches === 'explore' ? '' : this.alsoEl,
      h('div', { class: 'study-grid' },
        h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, this.evalBar, this.boardEl), nav, this.saveBtn),
        this.sideEl = h('div', { class: 'side-col' }, this.coachEl || '', this.panelTabs(), this.engineEl, ...(o.branches === 'explore' ? [this.branches.el, this.alsoEl] : []), this.explorer.el, this.commentEl, this.editEl || '', this.treeEl, o.branches === 'chapter' ? this.branches.el : '', o.extra ? h('div', { class: 'side-extra' }, o.extra) : ''),
      ),
    );
    this.cg = Chessground(this.boardEl.firstChild, {
      orientation: this.orientation,
      coordinates: true,
      animation: { duration: 150 },
      highlight: { lastMove: true, check: true },
      movable: { free: false, showDests: true, events: { after: (from, to) => this.userMove(from, to) } },
      draggable: { showGhost: true },
      premovable: { enabled: false },
      // Shapes drawn on an editable chapter belong to the position and are saved with it.
      // Draw an arrow again to remove it; "Clear arrows" removes them all.
      drawable: { enabled: true, eraseOnClick: !o.editable, onChange: (shapes) => this.recordShapes(shapes) },
      events: { select: (key) => this.drawTap(key) },
    });
    // chessground also clears drawings on a left click on an empty square, whatever eraseOnClick
    // says. Remember which button started each action so recordShapes can tell the two apart.
    // chessground caches where the board sits on screen and only re-measures on scroll or
    // window resize. Text above the board (opening name, "Also in" chips)
    // changes height as you step through moves, moving the board without either event, so
    // taps landed on the wrong square. Re-measure at the start of every touch or click
    // (capture phase, so it runs before chessground's own handler).
    const remeasure = () => { if (this.cg) this.cg.state.dom.bounds.clear(); };
    this.boardEl.addEventListener('mousedown', (e) => { remeasure(); this.pointerButton = e.button; }, true);
    this.boardEl.addEventListener('touchstart', () => { remeasure(); this.pointerButton = 0; }, { capture: true, passive: true });
    this.update();
  }

  flip() {
    this.orientation = this.orientation === 'white' ? 'black' : 'white';
    this.cg.set({ orientation: this.orientation });
  }

  async userMove(from, to, promotion) {
    if (!promotion && isPromotion(this.node.fen, from, to)) {
      promotion = await pickPromotion(turnColor(this.node.fen));
      if (this.destroyed) return;
      if (!promotion) { this.update(); return; }
    }
    const ch = new Chess(this.node.fen);
    let mv;
    try { mv = ch.move({ from, to, promotion }); } catch (e) { this.update(); return; }
    const uci = mv.from + mv.to + (mv.promotion || '');
    let child = this.node.children.find((c) => c.uci === uci);
    if (!child) {
      if (this.opts.editable) this.snapshot();
      child = makeNode(this.node, mv.san, uci, ch.fen(), { added: true });
      this.node.children.push(child);
      if (this.opts.editable) this.dirty = true;
    }
    this.goto(child);
  }

  // Plays several moves from here, adding those the tree does not have.
  playSans(sans) {
    const ch = new Chess(this.node.fen);
    let n = this.node;
    let saved = false;
    for (const san of sans) {
      const mv = ch.move(san);
      const uci = mv.from + mv.to + (mv.promotion || '');
      let child = n.children.find((c) => c.uci === uci);
      if (!child) {
        if (this.opts.editable && !saved) { this.snapshot(); saved = true; this.dirty = true; }
        child = makeNode(n, mv.san, uci, ch.fen(), { added: true });
        n.children.push(child);
      }
      n = child;
    }
    this.goto(n);
  }

  // PGN of the moves from the start to the current position (no variations, no notes).
  linePgn() {
    const sans = pathTo(this.node).slice(1).map((n) => n.san);
    const headers = this.root.fen === START_FEN ? {} : { SetUp: '1', FEN: this.root.fen };
    return toPgn(headers, treeFromMoves(sans, this.root.fen));
  }

  // Go to the position reached by these moves (as far as the tree has them).
  gotoPath(ucis) {
    let n = this.root;
    for (const u of ucis) { const c = n.children.find((x) => x.uci === u); if (!c) break; n = c; }
    this.goto(n);
  }

  prev() { if (this.node.parent) this.goto(this.node.parent); }
  next() { if (this.node.children.length) this.goto(this.node.children[0]); }

  goto(node) {
    this.node = node;
    this.update();
    if (this.opts.onNodeChange) this.opts.onNodeChange(node);
  }

  update() {
    if (this.destroyed) return;
    const n = this.node;
    const color = turnColor(n.fen);
    const ch = new Chess(n.fen);
    this.branches?.show(pathTo(n));
    this.cg.set({
      fen: n.fen,
      turnColor: color,
      lastMove: n.uci ? [n.uci.slice(0, 2), n.uci.slice(2, 4)] : undefined,
      check: ch.inCheck() ? color : false,
      movable: { color: this.drawMode ? undefined : color, dests: legalDests(n.fen) },
      drawable: this.opts.editable
        ? { shapes: n.shapes.map((x) => ({ ...x })), autoShapes: this.shapes() }
        : { shapes: [], autoShapes: [...n.shapes, ...this.shapes()] },
      selected: undefined,
    });
    this.renderTree();
    this.renderEdit();
    this.renderOpening();
    this.renderAlso();
    if (this.coachEl) clear(this.coachEl).append(this.opts.coach(n) || '');
    this.explorer.show(n.fen);
    this.commentEl.classList.add('hidden');
    this.saveBtn.classList.toggle('hidden', !(this.opts.editable && this.dirty));
    if (this.engineOn) this.runEngine();
  }

  // ---- Editing (editable chapters only) ------------------------------------------------

  snapshot() {
    this.history.push(toPgn(this.opts.headers || {}, this.root));
    if (this.history.length > UNDO_LIMIT) this.history.shift();
  }

  // Run an edit with undo support, then redraw.
  edit(fn) {
    this.snapshot();
    const r = fn();
    if (r === false) { this.history.pop(); return; }
    this.dirty = true;
    this.update();
  }

  undo() {
    const pgn = this.history.pop();
    if (!pgn) return;
    // Rebuild the tree and walk back to the same position by its moves.
    const path = pathTo(this.node).slice(1).map((n) => n.uci);
    this.root = parseGame(pgn).root;
    let n = this.root;
    for (const u of path) { const c = n.children.find((x) => x.uci === u); if (!c) break; n = c; }
    this.node = n;
    this.dirty = true;
    this.update();
  }

  recordShapes(shapes) {
    if (!this.opts.editable || this.destroyed) return;
    const clean = shapes.filter((x) => BRUSHES.includes(x.brush)).map((x) => (x.dest ? { orig: x.orig, dest: x.dest, brush: x.brush } : { orig: x.orig, brush: x.brush }));
    if (JSON.stringify(clean) === JSON.stringify(this.node.shapes)) return;
    if (this.pointerButton !== 2) {
      // A clear caused by a left click or tap: put the saved shapes back.
      this.cg.set({ drawable: { shapes: this.node.shapes.map((x) => ({ ...x })) } });
      return;
    }
    this.snapshot();
    this.node.shapes = clean;
    this.dirty = true;
    this.saveBtn.classList.remove('hidden');
    this.renderEdit();
  }

  // Draw mode (for touch screens): tap a square, then another for an arrow, or the same
  // square again for a circle. Tapping an existing shape removes it.
  setDrawMode(on) {
    this.drawMode = on;
    this.drawFrom = null;
    this.update();
  }

  drawTap(key) {
    if (!this.drawMode || !this.opts.editable) return;
    if (!this.drawFrom) {
      this.drawFrom = key;
      this.cg.set({ drawable: { autoShapes: [...this.shapes(), { orig: key, brush: 'paleGrey' }] } });
      return;
    }
    const shape = key === this.drawFrom ? { orig: key, brush: this.drawBrush } : { orig: this.drawFrom, dest: key, brush: this.drawBrush };
    this.drawFrom = null;
    const n = this.node;
    const same = (x) => x.orig === shape.orig && x.dest === shape.dest;
    this.edit(() => {
      const existing = n.shapes.find(same);
      n.shapes = n.shapes.filter((x) => !same(x));
      if (!existing || existing.brush !== shape.brush) n.shapes.push(shape);
    });
  }

  deleteHere() {
    const n = this.node;
    this.edit(() => {
      const parent = deleteNode(n);
      if (!parent) return false;
      this.node = parent;
      return true;
    });
  }

  renderEdit() {
    if (!this.editEl) return;
    const n = this.node;
    const isRoot = !n.parent;
    const inMain = mainline(this.root).includes(n);
    const nagBtn = (nag) => h('button', {
      class: `nag-btn ${n.nags.includes(nag) ? 'on' : ''}`, title: NAG_TITLES[nag], disabled: isRoot,
      onclick: () => this.edit(() => { toggleNag(n, nag); }),
    }, nagSymbol(nag));
    const tool = (label, title, fn, { disabled = false, cls = '' } = {}) => h('button', { class: `btn small ${cls}`, title, disabled, onclick: fn }, label);
    clear(this.editEl).append(
      h('div', { class: 'edit-row' }, ...MOVE_NAGS.map(nagBtn), h('span', { class: 'edit-sep' }), ...JUDGEMENTS.map(nagBtn)),
      h('div', { class: 'edit-row' },
        tool(n.comment ? '✎ Edit note' : '✎ Add note', isRoot ? 'Note for the start of the chapter' : 'Note after this move', () => this.editNote()),
        tool('↑ Promote', 'Move this variation up one place', () => this.edit(() => promoteVariation(n)), { disabled: isRoot || n.parent.children[0] === n }),
        tool('Main line', 'Make this the main line', () => this.edit(() => { makeMainline(n); }), { disabled: isRoot || inMain }),
        tool('Delete', 'Delete this move and everything after it', () => this.deleteHere(), { disabled: isRoot, cls: 'danger' }),
        tool('↶ Undo', 'Undo (Ctrl+Z)', () => this.undo(), { disabled: !this.history.length }),
        n.shapes.length ? tool('Clear arrows', 'Remove the arrows and squares on this position', () => this.edit(() => { n.shapes = []; })) : ''),
      h('div', { class: 'edit-row' },
        tool(this.drawMode ? '✏ Drawing: tap two squares' : '✏ Draw', 'Draw arrows and circles by tapping squares (moves are paused while drawing)', () => this.setDrawMode(!this.drawMode), { cls: this.drawMode ? 'on' : '' }),
        ...(this.drawMode ? BRUSHES.map((b) => h('button', { class: `brush-dot ${b} ${this.drawBrush === b ? 'on' : ''}`, title: b, onclick: () => { this.drawBrush = b; this.renderEdit(); } })) : [])),
      h('div', { class: 'muted small edit-hint' }, 'Or right-drag on the board (Shift red, Alt blue, Shift+Alt yellow). Arrows are saved with this position.'),
    );
  }

  editNote() {
    const n = this.node;
    const ta = h('textarea', { class: 'input note-input', rows: 3, placeholder: n.parent ? `Note after ${n.san}` : 'Note for the start of the chapter' });
    ta.value = n.comment || '';
    const done = (keep) => {
      if (keep && ta.value.trim() !== (n.comment || '')) this.edit(() => { n.comment = ta.value.replace(/\s+/g, ' ').trim(); });
      else this.renderEdit();
    };
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); done(true); }
      if (e.key === 'Escape') { e.preventDefault(); done(false); }
    });
    clear(this.editEl).append(ta, h('div', { class: 'btnrow' },
      h('button', { class: 'btn small accent', onclick: () => done(true) }, 'Save note'),
      h('button', { class: 'btn small', onclick: () => done(false) }, 'Cancel'),
      h('span', { class: 'muted small' }, 'Ctrl+Enter saves, Esc cancels')));
    ta.focus();
  }

  // Redraws the arrows that are not part of the chapter.
  drawShapes() {
    if (this.cg && !this.destroyed) this.cg.set({ drawable: { autoShapes: [...(this.opts.editable ? [] : this.node.shapes), ...this.shapes()] } });
  }

  shapes() {
    const s = [...(this.opts.shapes ? this.opts.shapes(this.node) : [])];
    if (this.branches && !this.engineOn && (!this.isNarrow() || this.panel === 'branches')) s.push(...this.branches.shapes(this.node.fen));
    if (this.engineOn && this.engineLines[0] && this.engineLines[0].fen === this.node.fen) {
      const u = this.engineLines[0].pv[0];
      if (u) s.push({ orig: u.slice(0, 2), dest: u.slice(2, 4), brush: 'paleBlue' });
    }
    return s;
  }

  renderTree() {
    const cur = this.node;
    const hl = this.opts.highlights || new Map();
    const moveEl = (node, withNum) => {
      const whiteMoved = node.parent.fen.split(' ')[1] === 'w';
      const num = node.parent.fen.split(' ')[5];
      const numText = whiteMoved ? `${num}.` : withNum ? `${num}…` : '';
      const cls = ['mv', node === cur ? 'cur' : '', node.added ? 'added' : '', node.comment ? 'has-c' : '', hl.get(node.id) || ''].join(' ');
      const pre = node.preComment ? h('span', { class: 'pre-comment' }, node.preComment) : '';
      return h('span', { class: 'mv-wrap' }, pre, h('span', { class: cls, onclick: () => this.goto(node) },
        numText ? h('span', { class: 'num' }, numText) : '', node.san + nagText(node.nags),
        shareBadge(this.shareOf(node))));
    };
    // Writes `start` and its mainline; variations are nested after the move they replace.
    // The current move's note is shown right under it, inside the notation.
    const add = (container, node, withNum) => {
      container.append(moveEl(node, withNum));
      if (node === cur && node.comment) container.append(h('div', { class: 'inline-comment' }, node.comment));
      return node === cur && !!node.comment;
    };
    const line = (start, container, depth) => {
      let numberNext = add(container, start, true);
      let node = start;
      while (node.children.length) {
        const [main, ...vars] = node.children;
        const noted = add(container, main, numberNext);
        for (const v of vars) {
          const vEl = h('span', { class: `var d${Math.min(depth + 1, 3)}` });
          line(v, vEl, depth + 1);
          container.append(vEl);
        }
        numberNext = vars.length > 0 || noted;
        node = main;
      }
    };
    clear(this.treeEl);
    if (this.root.comment) this.treeEl.append(h('div', { class: 'root-comment' }, this.root.comment));
    if (this.root.children.length) {
      const [main, ...vars] = this.root.children;
      const wrap = h('div', { class: 'line' });
      line(main, wrap, 0);
      for (const v of vars) { const vEl = h('span', { class: 'var d1' }); line(v, vEl, 1); wrap.append(vEl); }
      this.treeEl.append(wrap);
    }
    const curEl = this.treeEl.querySelector('.mv.cur');
    // Keep the current move visible on desktop (board is sticky there). On phones the
    // board sits above the list, so scrolling the page would push the board off screen.
    if (curEl && window.matchMedia('(min-width: 900px)').matches) curEl.scrollIntoView({ block: 'nearest' });
  }

  async toggleEngine() {
    this.engineOn = !this.engineOn;
    this.engineBtn.classList.toggle('on', this.engineOn);
    this.engineEl.classList.toggle('hidden', !this.engineOn);
    this.evalBar.classList.toggle('on', this.engineOn);
    if (!this.engineOn) { engine.stop(this); this.update(); return; }
    this.engineEl.textContent = 'Starting Stockfish 19…';
    try {
      const kind = await getSetting('engineKind', 'lite');
      const bridge = await getSetting('bridgeUrl', 'ws://localhost:8765');
      await engine.start(kind, bridge);
    } catch (e) {
      this.engineEl.textContent = `Engine error: ${e.message}`;
      return;
    }
    this.runEngine();
  }

  async runEngine() {
    const fen = this.node.fen;
    const ch = new Chess(fen);
    if (ch.isGameOver()) {
      this.engineEl.textContent = ch.isCheckmate() ? 'Checkmate' : 'Game over (draw)';
      return;
    }
    const depth = await getSetting('engineDepth', 20);
    const multipv = await getSetting('engineMultiPv', 3);
    const token = (this.engineToken = Symbol('job'));
    engine.stop(this);
    if (this.destroyed || !this.engineOn) return;
    try {
      await engine.analyse(fen, { depth, multipv, owner: this }, ({ depth: d, lines }) => {
        if (this.destroyed || this.engineToken !== token || this.node.fen !== fen) return;
        this.engineLines = lines.map((l) => ({ ...l, fen }));
        this.renderEngine(d);
      });
    } catch (e) {
      if (!this.destroyed && this.engineToken === token) this.engineEl.textContent = `Engine error: ${e.message}`;
    }
  }

  renderEngine(depth) {
    const lines = this.engineLines;
    if (!lines.length) return;
    const top = lines[0];
    const pct = Math.max(2, Math.min(98, 50 + 50 * Math.tanh(top.score / 4)));
    this.evalBar.firstChild.style.height = `${pct}%`;
    this.evalBar.classList.toggle('flipped', this.orientation === 'black');
    const name = engine.name || 'Stockfish 19';
    const kindLabel = { lite: 'lite (offline)', full: 'full (offline)', bridge: 'desktop native' }[engine.kind] || '';
    clear(this.engineEl).append(
      h('div', { class: 'engine-head' }, `${name} · ${kindLabel} · depth ${depth}`,
        engine.fallbackReason ? h('span', { class: 'warn' }, ` (fell back to lite: ${engine.fallbackReason})`) : ''),
      ...lines.map((l) => h('div', { class: 'pv', onclick: () => this.playPv(l) },
        h('b', {}, l.label), h('span', {}, l.san.slice(0, 10).join(' ')))),
    );
    this.cg.set({ drawable: { autoShapes: this.shapes() } });
  }

  // Click a PV line: add its first move as a branch and go there.
  playPv(line) {
    const u = line.pv[0];
    this.userMove(u.slice(0, 2), u.slice(2, 4), u[4]);
  }

  async save() {
    if (!this.opts.onSave) return;
    await this.opts.onSave(this.root);
    // mark added moves as saved
    const stack = [this.root];
    while (stack.length) { const x = stack.pop(); x.added = false; stack.push(...x.children); }
    this.dirty = false;
    this.update();
  }
}

export { pathTo };
