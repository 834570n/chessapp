// The Guides part of the Study tab: a list of opening guides, a page for each one, and the
// player that walks through its lines with explanations and arrows.
import { Chessground } from '../chessboard.js';
import { h, clear, toast } from '../ui.js';
import { ICONS } from '../icons.js';
import { legalDests } from '../srs.js';
import { nagText, treeFromMoves } from '../pgn.js';
import { alternatives, keyPositions, stepLabel } from '../guides.js';
import { canDrill } from '../guideDrills.js';
import { richText } from '../glossary.js';
import { SIDES, sideHead, sideTag } from '../side.js';
import '../guide.css';

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const lastMove = (step) => (step.uci ? [step.uci.slice(0, 2), step.uci.slice(2, 4)] : undefined);

function diagram(step, orientation) {
  const host = h('div', { class: 'guide-diagram' });
  queueMicrotask(() => {
    if (!host.isConnected) return;
    Chessground(host, { fen: step.fen, orientation, viewOnly: true, coordinates: false, lastMove: lastMove(step), drawable: { enabled: false, autoShapes: step.shapes } });
  });
  return host;
}

export function guideRow(title, sub, onclick) {
  return h('button', { class: 'row slim guide-row', onclick },
    h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, title), h('span', { class: 'row-sub' }, sub)),
    h('span', { class: 'chev' }, '›'));
}

// open(guide) shows a guide; play(guide, line) starts one line. `view` remembers which side you were looking at.
export function guideList(guides, { open, play, view = {} }) {
  const search = h('input', { class: 'input', type: 'search', placeholder: 'Opening (Panov, Lasker)', 'aria-label': 'Search the guides' });
  const list = h('div');
  const sides = h('div', { class: 'chips side-picker', role: 'radiogroup', 'aria-label': 'The side you play' });
  const render = () => {
    const words = search.value.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const matches = (text) => words.every((w) => text.toLowerCase().includes(w));
    clear(list);
    clear(sides).append(...[['', 'Both sides'], ['white', 'White'], ['black', 'Black']].map(([id, label]) => h('button', {
      class: `chip ${(view.side || '') === id ? 'active' : ''}`, role: 'radio', 'aria-checked': String((view.side || '') === id), onclick: () => { view.side = id; render(); },
    }, label)));
    for (const side of SIDES) if (!view.side || view.side === side) renderSide(side, words, matches);
    if (!list.children.length) list.append(h('div', { class: 'empty' }, 'No guide covers that yet. The Map lists every opening.'));
  };
  const renderSide = (side, words, matches) => {
    const cards = h('div', { class: 'guide-cards' });
    for (const g of guides.filter((x) => x.side === side)) {
      const hits = words.length ? g.lines.filter((l) => matches(`${g.name} ${l.name}`)) : [];
      if (words.length && !hits.length) continue;
      const cover = keyPositions(g)[g.side === 'white' ? 1 : 2];
      cards.append(h('div', { class: 'card guide-card' },
        h('div', { class: 'guide-card-top' }, diagram(cover.step, g.side), h('div', {},
          h('h2', {}, g.name),
          h('div', {}, sideTag(g.side), h('div', { class: 'muted small' }, `${count(g.lines.length, 'line')} · ${count(keyPositions(g).length, 'key position')}`)),
          h('p', {}, g.intro),
          h('button', { class: 'btn accent', onclick: () => open(g) }, 'Open guide'))),
        ...hits.filter(() => !matches(g.name)).map((l) => guideRow(l.name, l.summary, () => play(g, l)))));
    }
    if (cards.children.length) list.append(sideHead(side, side === 'white' ? 'You move first and choose the opening.' : 'Your answers to White’s first move.'), cards);
  };
  search.addEventListener('input', render);
  render();
  return h('div', {}, h('div', { class: 'map-search' }, search), sides, list);
}

// play(guide, line, ply) starts a line; drill() opens the lesson for its next line.
export function guidePage(guide, { play, drill }) {
  const groups = [...new Set(guide.lines.map((l) => l.group))];
  return h('div', {},
    h('div', { class: 'section-head' }, h('h2', {}, guide.name), h('div', {}, sideTag(guide.side)), h('p', { class: 'section-idea' }, guide.intro),
      h('div', { class: 'btnrow' }, h('button', { class: 'btn accent', onclick: () => play(guide, guide.lines[0], 0) }, 'Start with the main line'),
        h('button', { class: 'btn', onclick: () => drill() }, 'Learn the lines'))),
    h('div', { class: 'card' }, h('h2', {}, 'Key ideas'), h('ul', { class: 'guide-ideas' }, ...guide.ideas.map((i) => h('li', {}, ...richText(i))))),
    ...groups.map((name) => h('div', { class: 'card' }, h('h2', {}, name),
      ...guide.lines.filter((l) => l.group === name).map((l) => guideRow(l.name, l.summary, () => play(guide, l))))),
    h('div', { class: 'card' }, h('h2', {}, 'Key positions'),
      h('div', { class: 'guide-keys' }, ...keyPositions(guide).map(({ line, ply, step }) => h('button', { class: 'guide-key', onclick: () => play(guide, line, ply) },
        diagram(step, guide.side), h('b', {}, step.key), h('span', { class: 'muted small' }, `${stepLabel(step)}${nagText(step.nags)}`))))));
}

// Walks through a line. Next, the arrow keys and the right move on the board go forward;
// playing another move the guide covers switches to the line that has it.
// drill(line) opens the lesson for a line; analyse(tree) opens the current position on the free board; exit() returns to the guide.
export class GuidePlayer {
  constructor(container, guide, line, ply, { analyse, drill, exit }) {
    Object.assign(this, { guide, line, ply: ply ?? line.start, orientation: guide.side });
    this.lineEl = h('div', { class: 'guide-line' });
    this.cardEl = h('div', { class: 'guide-note', 'aria-live': 'polite' });
    this.altEl = h('div');
    this.movesEl = h('div', { class: 'tree guide-moves' });
    const host = h('div', { class: 'cg-board-host' });
    const icon = (title, html, onclick) => h('button', { class: 'btn icon', title, 'aria-label': title, html, onclick });
    this.prevBtn = icon('Back', ICONS.prev, () => this.go(this.ply - 1));
    this.nextBtn = h('button', { class: 'btn accent guide-next', onclick: () => this.next() });
    container.append(this.lineEl, h('div', { class: 'study-grid has-coach' },
      h('div', { class: 'board-col' }, h('div', { class: 'cg-wrap-outer' }, host),
        h('div', { class: 'nav' }, icon('Start', ICONS.first, () => this.go(0)), this.prevBtn, this.nextBtn,
          icon('Flip board', ICONS.flip, () => { this.orientation = this.orientation === 'white' ? 'black' : 'white'; this.cg.set({ orientation: this.orientation }); }))),
      h('div', { class: 'side-col' }, this.cardEl, this.altEl, this.movesEl,
        h('div', { class: 'guide-legend muted small' }, ...[['green', 'the idea'], ['red', 'a threat or weak point'], ['blue', 'a further plan'], ['yellow', 'a key square']]
          .map(([c, t]) => h('span', {}, h('i', { class: c }), t))),
        h('div', { class: 'btnrow' },
          this.keyBtn = h('button', { class: 'btn small', onclick: () => this.go(this.nextKey()) }, 'Next key position'),
          this.drillBtn = h('button', { class: 'btn small', onclick: () => drill(this.line) }, 'Learn this line'),
          h('button', { class: 'btn small', onclick: () => analyse(treeFromMoves(this.line.steps.slice(1, this.ply + 1).map((s) => s.san))) }, 'Analyse this position')))));
    this.exit = exit;
    this.cg = Chessground(host, {
      orientation: this.orientation, animation: { duration: 200 }, premovable: { enabled: false }, drawable: { enabled: false },
      movable: { free: false, events: { after: (from, to) => this.tryMove(from + to) } },
    });
    // chessground caches the board's place on the page; the text above can move it.
    const remeasure = () => this.cg.state.dom.bounds.clear();
    host.addEventListener('mousedown', remeasure, true);
    host.addEventListener('touchstart', remeasure, { capture: true, passive: true });
    this.onKey = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (e.key === 'ArrowRight') this.go(this.ply + 1);
      else if (e.key === 'ArrowLeft') this.go(this.ply - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', this.onKey);
    this.render();
  }

  destroy() { window.removeEventListener('keydown', this.onKey); this.cg.destroy(); }

  go(ply) {
    if (ply < 0 || ply >= this.line.steps.length) return;
    this.ply = ply;
    this.render();
  }

  follow(line, ply) { this.line = line; this.go(ply); }

  nextKey() { return this.line.steps.findIndex((s, i) => i > this.ply && s.key); }

  next() {
    if (this.ply < this.line.steps.length - 1) return this.go(this.ply + 1);
    const line = this.guide.lines[this.line.index + 1];
    if (line) this.follow(line, line.start); else this.exit();
  }

  tryMove(uci) {
    // No guide line has a promotion, so the squares identify the move.
    if (this.line.steps[this.ply + 1]?.uci === uci) return this.go(this.ply + 1);
    const alt = alternatives(this.guide, this.line, this.ply).find((a) => a.uci === uci);
    if (alt) return this.follow(alt.line, alt.ply);
    this.render();
    toast('That move isn’t in this guide. “Analyse this position” lets you try it.');
  }

  render() {
    const { line, ply, guide } = this;
    const step = line.steps[ply];
    const upcoming = line.steps[ply + 1];
    const color = step.fen.split(' ')[1] === 'w' ? 'white' : 'black';
    this.cg.set({
      fen: step.fen, turnColor: color, lastMove: lastMove(step), check: /[+#]$/.test(step.san || '') ? color : false,
      movable: { color, dests: legalDests(step.fen) }, drawable: { autoShapes: step.shapes },
    });
    clear(this.lineEl).append(h('b', {}, line.name), h('span', { class: 'muted small' }, `${line.group} · ${line.summary}`));
    this.prevBtn.disabled = ply === 0;
    this.nextBtn.textContent = upcoming ? `Next: ${stepLabel(upcoming)}` : guide.lines[line.index + 1] ? 'Next line' : 'Back to guide';
    this.keyBtn.disabled = this.nextKey() < 0;
    this.drillBtn.hidden = !canDrill(line);
    clear(this.cardEl).append(
      step.key ? h('div', { class: 'guide-keymark' }, `★ ${step.key}`) : '',
      h('h3', {}, ply ? `${stepLabel(step)}${nagText(step.nags)}` : 'Starting position'),
      h('p', {}, ...richText(step.text || (ply ? '' : 'Press Next to begin, or play the moves on the board.'))),
      upcoming ? '' : h('p', { class: 'muted' }, line.result ? `End of the game: ${line.result}` : 'End of this line.'));
    const alts = alternatives(guide, line, ply);
    clear(this.altEl).append(alts.length ? h('div', { class: 'guide-alts' }, h('div', { class: 'muted small' }, upcoming ? 'The guide also covers' : 'Continue with'),
      ...alts.map((a) => h('button', { class: 'sub-chip', onclick: () => this.follow(a.line, a.ply) }, h('b', {}, stepLabel(a.line.steps[a.ply])), h('span', { class: 'muted small' }, a.line.name)))) : '');
    clear(this.movesEl).append(...line.steps.slice(1).map((s, i) => h('button', {
      class: `mv ${i + 1 === ply ? 'cur' : ''} ${s.key ? 'key' : ''}`, title: s.key || undefined, 'aria-current': i + 1 === ply ? 'step' : undefined, onclick: () => this.go(i + 1),
    }, s.ply % 2 ? h('span', { class: 'num' }, `${(s.ply + 1) / 2}.`) : '', s.san + nagText(s.nags), s.key ? ' ★' : '')));
  }
}
