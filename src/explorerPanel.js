// Explorer panel for the study board: moves played from the current position, with
// game counts and results, from the source the player picks.
import { h, clear } from './ui.js';
import { getSetting, setSetting } from './db.js';
import { explore, SOURCES, formatCount, compareMoves, moverScore, invalidateLocalExplorer, dataSource } from './explorer.js';
import { importPgnText } from './repertoire.js';

// Views listen for this to open a game (main.js); the panel has no router of its own.
export const openInApp = (tab, params) => window.dispatchEvent(new CustomEvent('app:navigate', { detail: { tab, params } }));

const pct = (x) => `${Math.round(x * 100)}%`;
export const DEFAULT_RATINGS = [1200, 1400, 1600];
export const RATING_BANDS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];
export const bandLabel = (r) => (r === 0 ? 'under 1000' : r === 2500 ? '2500+' : `${r}–${r + 199}`);
// Lichess ratings run higher than Chess.com rapid ratings: roughly 300 points at club level.
export function levelText(ratings) {
  const r = [...ratings].sort((a, b) => a - b);
  if (!r.length) return '';
  const lo = r[0];
  const hi = r.at(-1);
  if (hi === 2500) return `${lo}+`;
  return lo === 0 ? `under ${hi + 200}` : `${lo}–${hi + 199}`;
}
export function bandsForChessCom(rating) {
  const est = rating + 300;
  const i = Math.max(0, RATING_BANDS.findLastIndex((b) => b <= est));
  return RATING_BANDS.slice(Math.max(0, i - 1), i + 2);
}

export async function explorerOptions() {
  return {
    token: await getSetting('lichessToken', ''),
    speeds: await getSetting('explorerSpeeds', ['blitz', 'rapid', 'classical']),
    ratings: await getSetting('explorerRatings', DEFAULT_RATINGS),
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
    getSetting('lichessToken', '').then((t) => { this.hasToken = !!t; });
    getSetting('explorerSource', 'masters').then((s) => { this.source = s; this.renderChips(); this.onChange(); });
  }

  renderChips() {
    clear(this.chips).append(...SOURCES.map((s) => h('button', {
      class: `chip small ${this.source === s.id ? 'active' : ''}`, title: s.title,
      onclick: () => { this.source = s.id; setSetting('explorerSource', s.id); this.renderChips(); this.onChange(); if (this.fen) this.load(this.fen); },
    }, s.label)));
  }

  // The one database behind move shares in the notation.
  dataSource() { return this.source ? dataSource(this.source, this.hasToken) : null; }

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
      const opts = await explorerOptions();
      if (source === 'compare') {
        const masters = await explore('masters', fen, opts);
        let club = null;
        let clubError = '';
        if (opts.token) { try { club = await explore('lichess', fen, opts); } catch (e) { clubError = e.message; } }
        data = { compare: true, masters, club, clubError, noToken: !opts.token, ratings: opts.ratings };
      } else {
        data = await explore(source, fen, opts);
      }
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
    if (data.compare) { this.renderCompare(data); return; }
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
      this.body.append(h('div', { class: 'ex-games' }, h('div', { class: 'muted small' }, 'Top games · ＋ adds one to your library'),
        ...data.topGames.slice(0, 5).map((g) => h('div', { class: 'ex-game-row' },
          h('a', { class: 'ex-game', href: `https://lichess.org/${g.id}`, target: '_blank', rel: 'noopener' },
            `${g.white} – ${g.black}`, h('span', { class: 'muted' }, ` ${g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½'} · ${g.year}`)),
          source === 'masters' ? h('button', { class: 'btn small ex-add', title: 'Add this game to your library', onclick: (e) => this.addMasterGame(g, e.currentTarget) }, '＋') : ''))));
    }
    // Library and your own games: list the games that reached this position.
    if (data.games && data.games.length) {
      const shown = data.games.slice(0, this.showAllGames ? 60 : 6);
      this.body.append(h('div', { class: 'ex-games' }, h('div', { class: 'muted small' }, `${data.games.length}${data.games.length >= 200 ? '+' : ''} game${data.games.length > 1 ? 's' : ''} reached this position`),
        ...shown.map((g) => h('button', { class: 'ex-game linkish', onclick: () => openInApp(source === 'library' ? 'library' : 'games', { game: g.id, fen: this.fen }) },
          `${g.white} – ${g.black}`, h('span', { class: 'muted' }, ` ${g.result === '1/2-1/2' ? '½-½' : g.result}${g.year ? ` · ${g.year}` : ''}`))),
        data.games.length > shown.length ? h('button', { class: 'ex-more', onclick: () => { this.showAllGames = true; this.render(data, source); } }, `Show ${Math.min(60, data.games.length) - shown.length} more`) : ''));
    }
    if (data.stale) this.body.append(h('div', { class: 'muted small ex-msg' }, 'Offline: showing saved results.'));
  }

  async addMasterGame(g, btn) {
    btn.disabled = true;
    try {
      const res = await fetch(`https://explorer.lichess.ovh/masters/pgn/${encodeURIComponent(g.id)}`);
      if (!res.ok) throw new Error(`Lichess answered ${res.status}`);
      await importPgnText(await res.text(), 'library', { prefix: 'u' });
      invalidateLocalExplorer('library');
      btn.textContent = '✓';
      btn.title = 'In your library (filed on the Opening Map by its moves)';
    } catch (e) {
      btn.disabled = false;
      btn.title = `Could not add: ${e.message}`;
      btn.textContent = '!';
    }
  }

  // Masters next to club players at your level, sorted by what you will meet.
  renderCompare(data) {
    const whiteToMove = this.fen.split(' ')[1] === 'w';
    const { masters, club } = data;
    const rows = compareMoves(masters, club, whiteToMove);
    const level = levelText(data.ratings);
    if (data.noToken) {
      this.body.append(h('div', { class: 'muted small ex-msg' }, 'Club statistics need a free Lichess token: add one in Settings > Advanced > Opening explorer. Showing masters only.'));
    } else if (data.clubError) {
      this.body.append(h('div', { class: 'muted small ex-msg' }, `Club statistics: ${data.clubError}`));
    }
    if (!rows.length) { this.body.append(h('div', { class: 'muted small ex-msg' }, 'No games from this position.')); return; }
    const table = h('div', { class: 'ex-table ex-compare' },
      h('div', { class: 'ex-row ex-head' }, h('span', { class: 'ex-san' }, 'Move'), h('span', { class: 'ex-share', title: `Lichess players rated ${level}` }, club ? 'Club' : ''), h('span', { class: 'ex-share' }, 'Masters'), h('span', { class: 'muted small' }, club ? 'Club results' : 'Results')));
    const main = rows.filter((r, i) => this.showAll || i < 6 || (r.club ? r.club.share : 0) >= 0.02 || (r.masters ? r.masters.share : 0) >= 0.05 || this.inTree(r.uci));
    for (const r of main) {
      const known = this.inTree(r.uci);
      const sc = moverScore(r.club, whiteToMove);
      const tags = [
        r.tag === 'club' ? h('span', { class: 'ex-tag club', title: 'Club players choose this far more often than masters: be ready for it' }, 'club favourite') : '',
        r.tag === 'masters' ? h('span', { class: 'ex-tag masters', title: 'Masters choose it; club players rarely find it' }, "masters' move") : '',
        r.trap ? h('span', { class: 'ex-tag trap', title: `At club level the side that plays it scores only ${pct(sc)}` }, `scores ${pct(sc)}`) : '',
      ];
      table.append(h('div', { class: `ex-row ${known ? 'in-tree' : ''}`, onclick: () => this.onMove(r.uci) },
        h('span', { class: 'ex-san' }, r.san, known ? h('span', { class: 'ex-tick' }, ' ✓') : ''),
        h('span', { class: 'ex-share' }, r.club ? pct(r.club.share) : club ? '–' : ''),
        h('span', { class: 'ex-share' }, r.masters ? pct(r.masters.share) : '–'),
        resultBar(r.club || r.masters),
        tags.some(Boolean) ? h('span', { class: 'ex-tags' }, ...tags) : ''));
    }
    const folded = rows.length - main.length;
    if (folded) table.append(h('button', { class: 'ex-more', onclick: () => { this.showAll = true; this.render(data, 'compare'); } }, `${folded} rarer move${folded > 1 ? 's' : ''}`));
    table.append(h('div', { class: 'ex-row ex-total' }, h('span', { class: 'ex-san' }, 'Σ'),
      h('span', { class: 'ex-share' }, club ? formatCount(club.total) : ''), h('span', { class: 'ex-share' }, formatCount(masters ? masters.total : 0)), ''));
    this.body.append(table);
    if (club && club.total) this.body.append(h('div', { class: 'muted small ex-msg' }, `Club: Lichess players rated ${level}. Tap a move to play it.`));
  }

  destroy() { this.destroyed = true; clearTimeout(this.timer); }
}

function resultBar(m) {
  const t = m.total || 1;
  const seg = (cls, n) => (n / t >= 0.12 ? h('span', { class: cls, style: { width: pct(n / t) } }, pct(n / t)) : h('span', { class: cls, style: { width: pct(n / t) } }));
  return h('span', { class: 'ex-bar' }, seg('w', m.white), seg('d', m.draws), seg('b', m.black));
}
