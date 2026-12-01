// Reusable study board: chessground + move tree + notes + engine panel.
import { Chessground } from 'chessground';
import { Chess } from 'chess.js';
import { makeNode, pathTo, nagText, mainline } from './pgn.js';
import { legalDests } from './srs.js';
import { engine } from './engine.js';
import { getSetting, setSetting } from './db.js';
import { isPromotion, pickPromotion } from './promotion.js';
import { ExplorerPanel } from './explorerPanel.js';
import { loadOpenings, openingAt } from './openings.js';
import { h, clear } from './ui.js';

function turnColor(fen) { return fen.split(' ')[1] === 'w' ? 'white' : 'black'; }

export class StudyBoard {
  // opts: {root, headers, title, orientation, startNode, editable, onSave, highlights: Map(nodeId -> cls), onNodeChange}
  constructor(container, opts) {
    this.opts = opts;
    this.root = opts.root;
    this.node = opts.startNode || this.root;
    this.dirty = false;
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
    };
    window.addEventListener('keydown', this.keyHandler);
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
    this.saveBtn = h('button', { class: 'btn accent hidden', onclick: () => this.save() }, 'Save line to chapter');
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
        h('div', { class: 'side-col' }, this.engineEl, this.explorer.el, this.commentEl, this.treeEl, o.extra || ''),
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
      drawable: { enabled: true },
    });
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
      child = makeNode(this.node, mv.san, uci, ch.fen(), { added: true });
      this.node.children.push(child);
      if (this.opts.editable) { this.dirty = true; }
    }
    this.goto(child);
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
      drawable: { autoShapes: this.shapes() },
    });
    this.renderTree();
    this.renderOpening();
    this.explorer.show(n.fen);
    this.commentEl.classList.add('hidden');
    this.saveBtn.classList.toggle('hidden', !(this.opts.editable && this.dirty));
    if (this.engineOn) this.runEngine();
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
