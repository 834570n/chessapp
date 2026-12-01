// Explorer panel for the study board: moves played from the current position, with
// game counts and results, from the source the player picks.
import { h, clear } from './ui.js';
import { getSetting, setSetting } from './db.js';
import { explore, SOURCES, formatCount } from './explorer.js';

const pct = (x) => `${Math.round(x * 100)}%`;

export async function explorerOptions() {
  return {
    token: await getSetting('lichessToken', ''),
    speeds: await getSetting('explorerSpeeds', ['blitz', 'rapid', 'classical']),
    ratings: await getSetting('explorerRatings', [1800, 2000, 2200]),
  };
}

export class ExplorerPanel {
  // onMove(uci): play a move on the board. inTree(uci): is that move already in the chapter?
  // onChange(): an answer arrived or the source changed (the board refreshes move shares).
  constructor({ onMove, inTree, onChange = () => {} }) {
    this.onMove = onMove;
    this.inTree = inTree;
    this.onChange = onChange;
    this.el = h('div', { class: 'explorer hidden' });
    this.chips = h('div', { class: 'ex-sources' });
    this.body = h('div', { class: 'ex-body' });
    this.el.append(this.chips, this.body);
    this.fen = null;
    this.timer = null;
    getSetting('explorerSource', 'masters').then((s) => { this.source = s; this.renderChips(); this.onChange(); });
  }

  renderChips() {
    clear(this.chips).append(...SOURCES.map((s) => h('button', {
      class: `chip small ${this.source === s.id ? 'active' : ''}`,
      onclick: () => { this.source = s.id; setSetting('explorerSource', s.id); this.renderChips(); this.onChange(); if (this.fen) this.load(this.fen); },
    }, s.label)));
  }

  setVisible(on) {
    this.el.classList.toggle('hidden', !on);
    this.visible = on;
    if (on && this.fen) this.load(this.fen);
  }

  // Called on every board move; waits briefly so stepping through a line doesn't send a request per move.
  show(fen) {
    if (fen !== this.fen) this.showAll = false;
    this.fen = fen;
    if (!this.visible) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.load(fen), 200);
  }

  async load(fen) {
    const source = this.source || 'masters';
    const token = Symbol('load');
    this.token = token;
    this.body.classList.add('loading-dim');
    let data;
    try {
      data = await explore(source, fen, await explorerOptions());
    } catch (e) {
      if (this.token !== token) return;
      this.body.classList.remove('loading-dim');
      clear(this.body).append(h('div', { class: 'muted small ex-msg' }, e.message));
      return;
    }
    if (this.token !== token || this.destroyed) return;
    this.body.classList.remove('loading-dim');
    this.render(data, source);
    this.onChange();
  }

  render(data, source) {
    clear(this.body);
    if (!data.total) {
      this.body.append(h('div', { class: 'muted small ex-msg' },
        source === 'library' ? 'No library games reach this position.' : source === 'mine' ? 'None of your synced games reach this position.' : 'No games from this position.'));
      return;
    }
    const table = h('div', { class: 'ex-table' });
    // Rare moves (under 1%) stay folded unless they're already in the chapter.
    const main = data.moves.filter((m, i) => this.showAll || i < 5 || m.share >= 0.01 || this.inTree(m.uci));
    const folded = data.moves.length - main.length;
    for (const m of main) {
      const known = this.inTree(m.uci);
      table.append(h('div', { class: `ex-row ${known ? 'in-tree' : ''}`, title: known ? 'Already in this chapter' : 'Play this move', onclick: () => this.onMove(m.uci) },
        h('span', { class: 'ex-san' }, m.san, known ? h('span', { class: 'ex-tick' }, ' ✓') : ''),
        h('span', { class: 'ex-share' }, pct(m.share)),
        h('span', { class: 'ex-count' }, formatCount(m.total)),
        resultBar(m)));
    }
    if (folded) table.append(h('button', { class: 'ex-more', onclick: () => { this.showAll = true; this.render(data, source); } }, `${folded} rarer move${folded > 1 ? 's' : ''}`));
    table.append(h('div', { class: 'ex-row ex-total' },
      h('span', { class: 'ex-san' }, 'Σ'), h('span', { class: 'ex-share' }, ''), h('span', { class: 'ex-count' }, formatCount(data.total)), resultBar(data)));
    this.body.append(table);
    if (data.topGames && data.topGames.length) {
      this.body.append(h('div', { class: 'ex-games' }, h('div', { class: 'muted small' }, 'Top games'),
        ...data.topGames.slice(0, 4).map((g) => h('a', { class: 'ex-game', href: `https://lichess.org/${g.id}`, target: '_blank', rel: 'noopener' },
          `${g.white} – ${g.black}`, h('span', { class: 'muted' }, ` ${g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½'} · ${g.year}`)))));
    }
    if (data.stale) this.body.append(h('div', { class: 'muted small ex-msg' }, 'Offline: showing saved results.'));
  }

  destroy() { this.destroyed = true; clearTimeout(this.timer); }
}

function resultBar(m) {
  const t = m.total || 1;
  const seg = (cls, n) => (n / t >= 0.12 ? h('span', { class: cls, style: { width: pct(n / t) } }, pct(n / t)) : h('span', { class: cls, style: { width: pct(n / t) } }));
  return h('span', { class: 'ex-bar' }, seg('w', m.white), seg('d', m.draws), seg('b', m.black));
}
