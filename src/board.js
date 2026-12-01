// Reusable study board: chessground + move tree + notes + engine panel.
import { Chessground } from 'chessground';
import { Chess } from 'chess.js';
import {
  makeNode, pathTo, nagText, mainline, parseGame, toPgn,
  deleteNode, promoteVariation, makeMainline, toggleNag, nagSymbol, MOVE_NAGS,
} from './pgn.js';
import { legalDests } from './srs.js';
import { engine } from './engine.js';
import { getSetting, setSetting } from './db.js';
import { isPromotion, pickPromotion } from './promotion.js';
import { ExplorerPanel } from './explorerPanel.js';
import { loadOpenings, openingAt } from './openings.js';
import { h, clear } from './ui.js';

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

export class StudyBoard {
  // opts: {root, headers, title, orientation, startNode, editable, onSave, highlights: Map(nodeId -> cls), onNodeChange}
  constructor(container, opts) {
    this.opts = opts;
    this.root = opts.root;
    this.node = opts.startNode || this.root;
    this.dirty = false;
    this.history = [];
    this.engineOn = false;
    this.engineLines = [];
    this.orientation = opts.orientation || 'white';
    this.el = h('div', { class: 'study' });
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
    getSetting('explorerOn', true).then((on) => this.setExplorer(on));
  }

  setExplorer(on) {
    this.explorerOn = on;
    this.bookBtn.classList.toggle('on', on);
    this.explorer.setVisible(on);
    if (on) this.explorer.show(this.node.fen);
  }

  renderOpening() {
    if (!this.openings || this.destroyed) return;
    const o = openingAt(this.openings, pathTo(this.node));
    clear(this.openingEl);
    if (o) this.openingEl.append(h('b', {}, o.eco), ' ', o.name);
    this.openingEl.classList.toggle('inexact', !!o && !o.exact);
  }

  destroy() {
    this.destroyed = true;
    this.engineToken = null;
    this.explorer.destroy();
    window.removeEventListener('keydown', this.keyHandler);
    window.removeEventListener('beforeunload', this.unloadHandler);
    engine.stop();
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
    this.explorer = new ExplorerPanel({
      onMove: (u) => this.userMove(u.slice(0, 2), u.slice(2, 4), u[4]),
      inTree: (u) => this.node.children.some((c) => c.uci === u && !c.added),
    });
    this.saveBtn = h('button', { class: 'btn accent hidden', onclick: () => this.save() }, 'Save changes');
    this.editEl = o.editable ? h('div', { class: 'edit-bar' }) : null;
    const nav = h('div', { class: 'nav' },
      h('button', { class: 'btn', title: 'Start', onclick: () => this.goto(this.root) }, '⏮'),
      h('button', { class: 'btn', title: 'Back', onclick: () => this.prev() }, '◀'),
      h('button', { class: 'btn', title: 'Forward', onclick: () => this.next() }, '▶'),
      h('button', { class: 'btn', title: 'End', onclick: () => this.goto(mainline(this.node).at(-1)) }, '⏭'),
      h('button', { class: 'btn', title: 'Flip board', onclick: () => this.flip() }, '⇅'),
      this.bookBtn = h('button', { class: 'btn', title: 'Opening explorer', onclick: () => { setSetting('explorerOn', !this.explorerOn); this.setExplorer(!this.explorerOn); } }, 'Book'),
      this.engineBtn = h('button', { class: 'btn', title: 'Engine', onclick: () => this.toggleEngine() }, 'SF19'),
    );
    this.el.append(
      o.title ? h('div', { class: 'study-title' }, o.title) : '',
      this.openingEl,
      h('div', { class: 'study-grid' },
        h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, this.evalBar, this.boardEl), nav, this.saveBtn),
        h('div', { class: 'side-col' }, this.engineEl, this.explorer.el, this.commentEl, this.editEl || '', this.treeEl, o.extra || ''),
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
    });
    // chessground also clears drawings on a left click on an empty square, whatever eraseOnClick
    // says. Remember which button started each action so recordShapes can tell the two apart.
    this.boardEl.addEventListener('mousedown', (e) => { this.pointerButton = e.button; }, true);
    this.boardEl.addEventListener('touchstart', () => { this.pointerButton = 0; }, { capture: true, passive: true });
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
    this.cg.set({
      fen: n.fen,
      turnColor: color,
      lastMove: n.uci ? [n.uci.slice(0, 2), n.uci.slice(2, 4)] : undefined,
      check: ch.inCheck() ? color : false,
      movable: { color, dests: legalDests(n.fen) },
      drawable: this.opts.editable
        ? { shapes: n.shapes.map((x) => ({ ...x })), autoShapes: this.shapes() }
        : { shapes: [], autoShapes: [...n.shapes, ...this.shapes()] },
    });
    this.renderTree();
    this.renderEdit();
    this.renderOpening();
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
      h('div', { class: 'muted small edit-hint' }, 'Right-drag on the board to draw arrows and squares (Shift red, Alt blue, Shift+Alt yellow). They are saved with this position.'),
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

  shapes() {
    const s = [...(this.opts.shapes ? this.opts.shapes(this.node) : [])];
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
      return h('span', { class: cls, onclick: () => this.goto(node) },
        numText ? h('span', { class: 'num' }, numText) : '', node.san + nagText(node.nags));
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
    if (!this.engineOn) { engine.stop(); this.update(); return; }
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
    engine.stop();
    await engine.analyse(fen, { depth, multipv }, ({ depth: d, lines }) => {
      if (this.destroyed || this.engineToken !== token || this.node.fen !== fen) return;
      this.engineLines = lines.map((l) => ({ ...l, fen }));
      this.renderEngine(d);
    });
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
