// The Branches panel of a board: the roads from the position shown. Each move is a branch with the
// opening it leads to, thicker the more often masters play it; your own lines are marked, and so
// are the moves that transpose into another opening. Tap one to go there.
import { h, clear } from './ui.js';
import { getSetting, setSetting } from './db.js';
import { branchesAt, lineIndex, loadBranches, trail } from './branches.js';
import { loadTree, notation } from './book.js';
import { isLearned, loadLines } from './course.js';
import './branches.css';

const SHOWN = 6;
const ARROWS = 5;
const percent = (share) => (share === null ? '' : share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`);

export class BranchPanel {
  // onPlay(sans): play these moves. onGo(ply): back to a position on the way here. onChange(): the
  // arrows are different. `arrows`: whether this board shows them.
  constructor({ onPlay, onGo, onChange, arrows }) {
    Object.assign(this, { onPlay, onGo, onChange, arrows });
    this.el = h('section', { class: 'card compact branches', 'aria-label': 'Branches from this position' }, h('div', { class: 'muted small' }, 'Loading the map of openings…'));
    this.load();
  }

  async load() {
    this.arrowsOn = this.arrows && await getSetting('branchArrows', true);
    try { [this.map, this.tree] = await Promise.all([loadBranches(), loadTree()]); } catch (e) {
      clear(this.el).append(h('div', { class: 'muted small' }, 'The map of openings could not be loaded. Open the app online once, then try again.'));
      return;
    }
    this.refresh();
    // Your own lines come second: the branches are useful without them.
    try { this.lines = lineIndex((await loadLines()).lines, isLearned); this.refresh(); } catch (e) { /* the branches stay unmarked */ }
  }

  // `path`: the positions from the start to the one on the board.
  show(path) {
    if (path.at(-1).fen !== this.path?.at(-1).fen) {
      this.all = false;
      // A branch far down the list was tapped: show the new ones from the top.
      if (this.arrows && this.el.offsetParent && window.scrollY && window.matchMedia('(max-width: 899px)').matches) window.scrollTo(0, 0);
    }
    this.path = path;
    if (this.map) this.compute();
  }

  compute() {
    this.at = branchesAt(this.map, this.tree, this.path.at(-1).fen, { lines: this.lines });
    this.render();
  }

  refresh() { if (this.path) { this.compute(); this.onChange(); } }

  // The branches worth a place, a handful at most: yours first, then the common ones and those
  // with a name.
  get main() {
    const { branches } = this.at;
    const wanted = branches.filter((b, i) => !b.yours && (b.share >= 0.03 || i < 4 || (b.joins && !b.weak)));
    const chosen = new Set([...branches.filter((b) => b.yours?.own), ...branches.filter((b) => b.yours && !b.yours.own), ...wanted].slice(0, SHOWN));
    return branches.filter((b) => chosen.has(b));
  }

  shapes(fen) {
    if (!this.arrowsOn || !this.at || this.path.at(-1).fen !== fen) return [];
    return this.main.filter((b) => !b.weak).slice(0, ARROWS).map((b) => ({
      orig: b.uci.slice(0, 2), dest: b.uci.slice(2, 4), brush: b.yours?.own ? 'green' : b.joins ? 'blue' : 'paleGrey', modifiers: { lineWidth: 5 + Math.round(5 * Math.sqrt(b.share || 0)) },
    })).reverse(); // the most played on top
  }

  // "3.Bc4" or "3…Nc6", counted from the position on the board.
  number(sans, skip = 0) {
    const [, turn, , , , num] = this.path.at(-1).fen.split(' ');
    const ply = 2 * (Number(num) - 1) + (turn === 'w' ? 0 : 1);
    return notation([...Array(ply + skip).fill(''), ...sans], ply + skip);
  }

  render() {
    const { branches, crossings, roads, known, name } = this.at;
    const main = this.all ? branches : this.main;
    const rest = branches.filter((b) => !main.includes(b));
    const mine = rest.filter((b) => b.yours).length;
    const steps = trail(this.map, this.path.map((n) => n.fen));
    clear(this.el).append(
      h('div', { class: 'br-head' },
        steps.length ? h('div', { class: 'br-trail', role: 'group', 'aria-label': 'The way here' }, ...steps.flatMap((s, i) => [
          i ? h('span', { class: `br-sep ${s.joins ? 'joins' : ''}`, title: s.joins ? 'Transposed' : null }, s.joins ? '⇄' : '›') : '',
          h('button', { class: `br-step ${i === steps.length - 1 ? 'here' : ''}`, onclick: () => this.onGo(s.ply) }, s.name)])) : h('b', {}, 'Where the first move leads'),
        this.arrows ? h('button', { class: `chip small ${this.arrowsOn ? 'active' : ''}`, 'aria-pressed': String(!!this.arrowsOn), title: 'Show the branches as arrows on the board', onclick: () => { this.arrowsOn = !this.arrowsOn; setSetting('branchArrows', this.arrowsOn); this.render(); this.onChange(); } }, 'Arrows') : ''),
      known || branches.length ? '' : h('p', { class: 'small' }, 'No opening goes through this position. Step back to return to the map.'),
      known || !branches.length ? '' : h('p', { class: 'small' }, 'This position has no name, but these moves lead back to known openings.'),
      branches.length ? h('div', { class: 'br-map' }, ...main.map((b) => this.branch(b, name))) : '',
      rest.length ? h('button', { class: 'btn small br-more', onclick: () => { this.all = true; this.render(); } }, `${rest.length} more move${rest.length === 1 ? '' : 's'}${mine ? `, ${mine} in your lines` : ''}`) : '',
      crossings.length ? h('div', { class: 'br-block' }, h('b', {}, 'Transpositions further on'),
        ...crossings.map((c) => h('button', { class: 'br-cross', onclick: () => this.onPlay(c.sans) }, h('span', { class: 'br-cross-name' }, h('span', { class: 'br-swap' }, '⇄ '), c.name), h('span', { class: 'muted' }, this.number(c.sans))))) : '',
      roads.length ? h('div', { class: 'br-block' }, h('b', {}, 'Other move orders that lead here'), ...roads.slice(0, 3).map((r) => h('div', { class: 'muted br-road' }, notation(r)))) : '',
    );
    const trailEl = this.el.querySelector('.br-trail');
    if (trailEl) trailEl.scrollLeft = trailEl.scrollWidth;
  }

  branch(b, current) {
    const stays = b.to < 0 ? 'Leaves the named lines' : current ? `Stays in ${current.split(':')[0]}` : '';
    const white = this.path.at(-1).fen.split(' ')[1] === 'w';
    const lines = (n) => `${n} line${n === 1 ? '' : 's'}`;
    const notes = [
      b.joins ? h('span', { class: 'br-swap' }, 'Transposes') : '',
      b.yours?.own ? h('span', { class: 'br-yours' }, `You play this: ${b.yours.own.learned} of ${lines(b.yours.own.total)} learned`) : '',
      b.yours?.ready && !b.yours.own ? h('span', { class: 'muted' }, `Met in ${lines(b.yours.ready.total)} as ${white ? 'Black' : 'White'}, ${b.yours.ready.learned} learned`) : '',
      b.weak ? h('span', { class: 'br-weak' }, 'A mistake') : '',
    ].filter(Boolean);
    const label = b.joins || b.title;
    return h('div', { class: `br-row ${b.yours?.own ? 'yours' : ''} ${b.joins ? 'joins' : ''}`, style: `--w: ${(2 + 4 * Math.sqrt(b.share || 0)).toFixed(1)}px` },
      h('button', { class: 'br-move', onclick: () => this.onPlay([b.san]) },
        h('b', { class: 'br-san' }, this.number([b.san])),
        h('span', { class: `br-name ${label ? '' : 'muted'}` }, label || stays),
        h('span', { class: 'br-share muted', title: b.share === null ? null : 'How often masters play it' }, percent(b.share)),
        notes.length ? h('span', { class: 'br-notes' }, ...notes) : ''),
      b.next.length ? h('div', { class: 'br-next' }, ...b.next.map((n) => h('button', { class: `br-then ${n.yours ? 'yours' : ''} ${n.joins ? 'joins' : ''}`, onclick: () => this.onPlay([b.san, n.san]) },
        h('b', {}, this.number([n.san], 1)), n.joins ? h('span', { class: 'br-swap' }, ` ⇄ ${n.joins}`) : n.title ? ` ${n.title}` : ''))) : '');
  }
}
