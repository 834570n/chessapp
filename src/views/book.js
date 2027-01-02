// The opening book ("All openings" in the Openings tab): a contents page, and for each opening
// a table of its lines in chess notation beside a small board that follows the move you tap.
import { Chessground } from '../chessboard.js';
import { Chess } from 'chess.js';
import { h, clear } from '../ui.js';
import { ICONS } from '../icons.js';
import { GROUPS, displayName } from '../openingMap.js';
import { CHAPTERS, chapter, subChapters, sansOf } from '../bookChapters.js';
import { gamesFor, layout, loadGames, loadTree, notation, scoreAt, searchLines, verdict } from '../book.js';
import { movesAt } from '../bookTree.js';
import { branchesAt, loadBranches } from '../branches.js';
import { openingAt } from '../openings.js';
import { sideTag } from '../side.js';
import '../book.css';

const FOUND_LIMIT = 60;
const LIST_LIMIT = 30;

function sign(cp) {
  const v = verdict(cp);
  return v ? h('span', { class: `verdict ${v.side}`, title: `${v.text} (${v.score})`, 'aria-label': v.text }, v.sign) : '';
}

// A line's name without the opening's own name in front: "Two Knights Defense, Fritz Variation".
const shortName = (name) => name.replace(/^[^:]+: /, '');

function lineRow(line, onclick, { full = false } = {}) {
  return h('button', { class: 'bk-line', onclick },
    h('span', { class: 'bk-line-name' }, full ? line.name : shortName(line.name)),
    sign(line.cp),
    h('span', { class: 'bk-line-moves' }, notation(line.sans)));
}

// A list that starts short and grows on request.
function growing(items, limit, render) {
  const box = h('div', { class: 'bk-lines' });
  let shown = 0;
  const more = h('button', { class: 'btn small', onclick: () => grow(limit * 4) });
  const grow = (n) => {
    more.remove();
    box.append(...items.slice(shown, shown + n).map(render));
    shown += n;
    if (shown < items.length) { more.textContent = `Show more (${items.length - shown} left)`; box.append(more); }
  };
  grow(limit);
  return box;
}

const KEY = [['+−', 'White is winning'], ['±', 'White is clearly better'], ['⩲', 'White is slightly better'], ['=', 'about equal'],
  ['⩱', 'Black is slightly better'], ['∓', 'Black is clearly better'], ['−+', 'Black is winning']];
const signKey = () => h('details', { class: 'bk-key muted small' }, h('summary', {}, 'What the signs mean'),
  h('div', {}, ...KEY.map(([s, text]) => h('span', {}, h('b', {}, s), ` ${text}`))),
  h('p', {}, 'The verdict is Stockfish 19’s, for the position at the end of the line. +1.0 means White stands as well as if a pawn ahead. The moves in the tables are mostly the ones masters play; traps and mistakes are there to be recognised, and the text says so.'));

// A main opening as a card: the position that defines it, its main line and who is better.
function mainCard(book, c, open, sides) {
  const board = h('div', { class: 'bk-card-board' });
  const main = book.chapters.get(c.id).columns[0];
  const g = new Chess();
  let last;
  for (const san of sansOf(c.moves)) last = g.move(san);
  queueMicrotask(() => { if (board.isConnected) Chessground(board, { fen: g.fen(), orientation: sides[0] === 'black' ? 'black' : 'white', viewOnly: true, coordinates: false, lastMove: [last.from, last.to] }); });
  const words = displayName(c).split(/(?<= )/); // the sign stays on the line of the last word
  const end = words.pop();
  return h('button', { class: 'bk-card', onclick: () => open(c.id) }, board, h('div', {},
    h('div', { class: 'bk-card-name' }, ...words, h('span', { class: 'bk-keep' }, end, ' ', sign(scoreAt(book, sansOf(c.moves))))),
    sides.length ? h('div', { class: 'side-tags' }, ...sides.map((side) => sideTag(side))) : '',
    h('div', { class: 'bk-line-moves' }, notation(main.sans.slice(0, 10))),
    h('div', { class: 'bk-card-keys muted small' }, `${book.chapters.get(c.id).columns.length} lines · ${book.chapters.get(c.id).keys.length} key position${book.chapters.get(c.id).keys.length === 1 ? '' : 's'}`)));
}

// open(id, line) shows an opening's table, on a given line if there is one. `view` remembers
// which list was open: the main openings or all of them. sides(id): the sides you play an opening from.
export function bookContents(book, { open, view = {}, sides = () => [] }) {
  const search = h('input', { class: 'input', type: 'search', placeholder: 'Name, ECO code or moves (e4 e5 f4)', 'aria-label': 'Search every opening', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' });
  const body = h('div');
  const main = () => h('div', {}, ...GROUPS.map((g) => [g, CHAPTERS.filter((c) => c.group === g.id && book.chapters.get(c.id).keys.length)]).filter(([, list]) => list.length).map(([g, list]) => h('section', { class: 'bk-group' },
    h('h3', {}, g.name), h('div', { class: 'bk-cards' }, ...list.map((c) => mainCard(book, c, open, sides(c.id)))))));
  const pick = (all) => { view.all = all; render(); };
  const tabs = h('div', { class: 'chips bk-views' });
  const contents = () => h('div', { class: 'bk-contents' }, ...GROUPS.map((g) => h('section', { class: 'bk-group' },
    h('h3', {}, g.name),
    ...CHAPTERS.filter((c) => c.group === g.id).map((c) => h('button', { class: `bk-entry ${c.parent ? 'sub' : ''}`, onclick: () => open(c.id) },
      h('span', { class: 'bk-entry-name' }, displayName(c)),
      sign(scoreAt(book, sansOf(c.moves))),
      h('span', { class: 'bk-line-moves' }, notation(sansOf(c.moves))))))));
  const render = () => {
    const q = search.value.trim();
    clear(tabs).append(...[['Main openings', false], ['Every opening', true]].map(([label, all]) => h('button', { class: `chip ${!q && Boolean(view.all) === all ? 'active' : ''}`, onclick: () => { search.value = ''; pick(all); } }, label)));
    if (!q) { clear(body).append(view.all ? contents() : main()); return; }
    const found = searchLines(book.named, q);
    clear(body).append(
      h('p', { class: 'muted small' }, found.length ? `${found.length} line${found.length === 1 ? '' : 's'}` : 'Nothing matches. Try part of a name, or the first few moves.'),
      growing(found, FOUND_LIMIT, (l) => lineRow(l, () => open(l.chapter, l), { full: true })));
  };
  search.addEventListener('input', render);
  render();
  return h('div', { class: 'book' }, h('p', { class: 'muted small' }, `Every opening in chess notation: ${CHAPTERS.length} tables and ${book.named.length.toLocaleString('en')} named lines, each with who stands better.`), search, tabs, body, signKey());
}

export class BookPage {
  // actions: open(id), explore(line, ply)
  constructor(host, book, id, { line = null, ply = null, names = {}, sides = [], actions }) {
    this.book = book;
    this.chapter = chapter(id);
    this.names = names;
    this.sides = sides;
    this.actions = actions;
    const { columns, named, keys } = book.chapters.get(id);
    this.keys = keys;
    this.columns = columns;
    this.named = named;
    this.table = layout(columns);
    this.start = sansOf(this.chapter.moves).length;
    this.orientation = sides[0] === 'black' ? 'black' : 'white';
    this.el = h('div', { class: 'book bk-page' });
    clear(host).append(this.el);
    this.render();
    this.keyHandler = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      const col = this.columns.indexOf(this.line);
      if (e.key === 'ArrowLeft') this.step(-1);
      else if (e.key === 'ArrowRight') this.step(1);
      else if (e.key === 'ArrowUp' && col > 0) this.show(this.columns[col - 1]);
      else if (e.key === 'ArrowDown' && col >= 0 && col < this.columns.length - 1) this.show(this.columns[col + 1]);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', this.keyHandler);
    if (line) this.show(line, ply ?? line.sans.length); else this.show(columns[0], this.start);
    // Extras: the page works without them.
    loadTree().then((tree) => { this.tree = tree; if (this.el.isConnected) this.renderNext(); }).catch(() => {});
    loadBranches().then((map) => { this.map = map; if (this.el.isConnected) this.renderNext(); }).catch(() => {});
    loadGames().then((data) => { if (this.el.isConnected) this.renderGames(gamesFor(data, id)); }).catch(() => {});
  }

  destroy() {
    window.removeEventListener('keydown', this.keyHandler);
    if (this.cg) this.cg.destroy();
  }

  step(by) { this.show(this.line, Math.max(0, Math.min(this.line.sans.length, this.ply + by))); }

  // Plays a move from the position on the board: along a column if one goes that way, or off
  // the table into a line of your own.
  follow(san) {
    const sans = [...this.line.sans.slice(0, this.ply), san];
    const goes = (l) => sans.every((m, i) => l.sans[i] === m);
    const line = goes(this.line) ? this.line : this.columns.find(goes) || { free: true, sans };
    this.show(line, sans.length);
  }

  // Stockfish's score after `ply` moves of the line, from the tables or the masters' moves.
  score(ply = this.ply) {
    const { sans } = this.line;
    return scoreAt(this.book, sans.slice(0, ply)) ?? (ply ? movesAt(this.tree, this.nodes[ply - 1].fen)?.moves.find((m) => m.san === sans[ply - 1])?.cp ?? null : null);
  }

  // Puts the position after `ply` moves of a line on the board.
  show(line, ply = line.sans.length) {
    if (line !== this.line) {
      const g = new Chess();
      this.nodes = [{ fen: g.fen() }, ...line.sans.map((san) => { const m = g.move(san); return { fen: g.fen(), lastMove: [m.from, m.to] }; })];
    }
    this.line = line;
    this.ply = ply;
    const at = this.nodes[ply];
    const turn = at.fen.split(' ')[1] === 'w' ? 'white' : 'black';
    this.cg.set({ fen: at.fen, orientation: this.orientation, turnColor: turn, lastMove: at.lastMove, check: /[+#]$/.test(line.sans[ply - 1] || ''), drawable: { autoShapes: line.shapes && ply === line.sans.length ? line.shapes : [] } });
    this.renderInfo();
    this.renderNext();
    this.mark();
  }

  renderInfo() {
    const { line, ply } = this;
    const col = this.columns.indexOf(line);
    const atStart = ply <= this.start && col >= 0;
    const done = ply === line.sans.length;
    const here = this.score();
    // Only a line from the tables has a verdict of its own to fall back on.
    const cp = here ?? line.cp ?? null;
    const v = verdict(cp);
    const opening = openingAt(this.names, this.nodes.slice(0, ply + 1));
    const current = opening ? shortName(opening.name) : displayName(this.chapter);
    const title = atStart ? displayName(this.chapter) : line.key || (done && col >= 0) ? line.name : done && line.name ? shortName(line.name) : current;
    const where = col >= 0 ? ` · line ${col + 1}` : line.key ? ' · key position' : line.free ? ' · off the table' : '';
    const text = line.game ? `${line.white} – ${line.black}, ${line.event} ${line.year} (${line.result}). ${ply < line.until ? 'The game follows this line.' : ply === line.until ? 'This is where the game leaves the table.' : 'Step on to see how it went.'}`
      : line.free ? 'You are following moves masters play. Go back to return to the table.'
        : atStart || !line.idea ? this.chapter.idea : line.idea;
    clear(this.infoEl).append(
      h('div', { class: 'bk-now muted small' }, ply ? notation(line.sans.slice(0, ply), ply - 1) : 'Start', where),
      h('h3', {}, title));
    if (v) {
      this.infoEl.append(
        h('div', { class: `bk-verdict ${v.side}` }, h('b', {}, v.sign), ` ${v.text} `, h('span', { class: 'muted' }, v.score)),
        h('div', { class: 'bk-bar', 'aria-hidden': 'true' }, h('i', { style: { width: `${Math.max(3, Math.min(97, 50 + 50 * Math.tanh(cp / 300)))}%` } })),
        here === null ? h('div', { class: 'muted small' }, 'At the end of this line') : '');
    }
    this.infoEl.append(h('p', {}, text));
  }

  // The moves masters play from here, to follow any of them.
  renderNext() {
    const at = this.tree && movesAt(this.tree, this.nodes[this.ply].fen);
    clear(this.nextEl);
    if (!this.tree) return;
    if (!at || !at.moves.length) { this.nextEl.append(h('span', { class: 'muted small' }, at ? 'The book ends here. Explore goes on.' : 'No master games stored here. Explore goes on.')); return; }
    const next = this.line.sans[this.ply];
    // Where a move starts another named line, or crosses into another opening.
    const roads = new Map(this.map ? branchesAt(this.map, this.tree, this.nodes[this.ply].fen).branches.map((b) => [b.san, b]) : []);
    const leads = (b) => (b?.joins ? h('span', { class: 'bk-joins', title: `Transposes to ${b.joins}` }, `⇄ ${b.joins}`) : b?.title ? h('span', { class: 'muted' }, b.title) : '');
    this.nextEl.append(
      h('span', { class: 'bk-next-head muted small', title: `White won ${at.white}%, ${at.draws}% drawn, Black won ${at.black}%` }, 'Masters play', h('span', { class: 'bk-wide' }, ` · ${at.total.toLocaleString('en')} games: White won ${at.white}%, ${at.draws}% drawn, Black won ${at.black}%`)),
      ...at.moves.map((m) => h('button', { class: `bk-next-mv ${m.san === next ? 'here' : ''}`, onclick: () => this.follow(m.san) },
        h('b', {}, m.san), h('span', { class: 'muted' }, m.share ? `${m.share}%` : '<1%'), sign(m.cp), leads(roads.get(m.san)))));
    this.nextEl.scrollLeft = 0;
  }

  // Real games under the idea of each line.
  renderGames(games) {
    games.forEach((list, i) => {
      const host = this.el.querySelector(`.bk-games[data-line="${i}"]`);
      if (!host) return;
      clear(host).append(...list.map((g) => { const el = h('button', { class: 'bk-game', title: `Play through ${g.white} – ${g.black}`, onclick: () => this.show(g, g.until) },
        h('b', {}, `${g.white} – ${g.black}`), ` ${g.year}`, h('span', { class: 'muted' }, ` ${g.result.replace('1/2-1/2', '½–½')}`)); this.rows.set(g, el); return el; }));
    });
    this.mark();
  }

  // Highlights the current move, its column and its row in the lists.
  mark() {
    const col = this.columns.indexOf(this.line);
    for (const el of this.el.querySelectorAll('.on')) el.classList.remove('on');
    if (col < 0) { this.rows.get(this.line)?.classList.add('on'); return; }
    for (const el of this.el.querySelectorAll(`[data-col="${col}"]`)) el.classList.add('on');
    const cell = this.el.querySelector(`.bk-mv[data-at="${col}-${this.ply}"]`);
    if (cell) cell.classList.add('on');
    // Bring the column into view sideways only: the page itself must not move.
    const head = this.scroller.querySelector(`th[data-col="${col}"]`);
    const left = head.offsetLeft - this.scroller.querySelector('th').offsetWidth;
    const right = head.offsetLeft + head.offsetWidth;
    if (left < this.scroller.scrollLeft) this.scroller.scrollLeft = left;
    else if (right > this.scroller.scrollLeft + this.scroller.clientWidth) this.scroller.scrollLeft = right - this.scroller.clientWidth;
  }

  renderTable() {
    const { shared, rows } = this.table;
    const move = (m, i) => (m ? h('button', { class: `bk-mv ${m.same ? 'same' : ''}`, 'data-at': `${i}-${m.ply}`, onclick: () => this.show(this.columns[i], m.ply) }, m.san) : h('span'));
    this.scroller = h('div', { class: 'bk-scroll' }, h('table', { class: 'bk-table', style: `--cols: ${this.columns.length}` },
      h('thead', {}, h('tr', {}, h('th', { class: 'bk-num' }), ...this.columns.map((c, i) => h('th', { 'data-col': i, scope: 'col' },
        h('button', { onclick: () => this.show(c) }, h('b', {}, i + 1), h('span', {}, c.name)))))),
      h('tbody', {}, ...rows.map((r) => h('tr', {}, h('th', { class: 'bk-num', scope: 'row' }, r.number),
        ...r.cells.map((pair, i) => h('td', { 'data-col': i }, h('div', { class: 'bk-pair' }, ...pair.map((m) => move(m, i)))))))),
      h('tfoot', {}, h('tr', {}, h('th', { class: 'bk-num' }), ...this.columns.map((c, i) => {
        const v = verdict(c.cp);
        return h('td', { 'data-col': i }, h('button', { class: `bk-foot ${v.side}`, onclick: () => this.show(c) }, h('b', {}, v.sign), h('span', {}, v.text.replace(' is ', ' '))));
      })))));
    const first = this.columns[0];
    return h('div', { class: 'bk-table-box' },
      h('div', { class: 'bk-shared' }, h('span', { class: 'muted' }, 'All lines begin '),
        ...first.sans.slice(0, shared).map((san, i) => h('button', { class: 'bk-mv', onclick: () => this.show(this.columns.includes(this.line) ? this.line : first, i + 1) }, i % 2 ? san : `${i / 2 + 1}.${san}`))),
      this.scroller);
  }

  renderNamed() {
    if (!this.named.length) return '';
    const row = (l) => { const el = lineRow(l, () => this.show(l)); this.rows.set(l, el); return el; };
    const body = h('div');
    const filter = h('input', { class: 'input', type: 'search', placeholder: 'Find a line by name or moves', 'aria-label': 'Find a named line in this opening', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' });
    const render = () => {
      const list = filter.value.trim() ? searchLines(this.named, filter.value) : this.named;
      clear(body).append(list.length ? growing(list, LIST_LIMIT, row) : h('p', { class: 'muted small' }, 'No line here matches.'));
    };
    filter.addEventListener('input', render);
    render();
    return h('section', { class: 'bk-named' }, h('h3', {}, `Every named line (${this.named.length})`), this.named.length > 12 ? filter : '', body);
  }

  renderKeys() {
    if (!this.keys.length) return '';
    return h('div', { class: 'bk-keys' }, h('span', { class: 'muted small' }, 'Key positions'), ...this.keys.map((k) => { const el = h('button', { class: 'chip small', onclick: () => this.show(k) }, k.name); this.rows.set(k, el); return el; }));
  }

  render() {
    const c = this.chapter;
    this.rows = new Map(); // lines that are not columns -> their buttons
    const btn = (title, icon, onclick) => h('button', { class: 'btn icon', title, 'aria-label': title, onclick, html: ICONS[icon] });
    const boardHost = h('div', { class: 'bk-board' });
    // On a phone the board is small; tap it to make it full width and back.
    const boardBox = h('button', { class: 'bk-board-box', 'aria-label': 'Make the board larger or smaller', onclick: () => { this.panel.classList.toggle('large'); this.cg.redrawAll(); } }, boardHost);
    this.infoEl = h('div', { class: 'bk-info', 'aria-live': 'polite' });
    this.nextEl = h('div', { class: 'bk-next' });
    this.panel = h('div', { class: 'bk-panel' }, boardBox, this.infoEl,
      h('div', { class: 'nav' }, btn('Start', 'first', () => this.show(this.line, 0)), btn('Back', 'prev', () => this.step(-1)), btn('Forward', 'next', () => this.step(1)),
        btn('End of line', 'last', () => this.show(this.line)), btn('Flip board', 'flip', () => { this.orientation = this.orientation === 'white' ? 'black' : 'white'; this.show(this.line, this.ply); }),
        h('button', { class: 'btn', title: 'Open these moves on the free board', onclick: () => this.actions.explore(this.line, this.ply) }, 'Explore')),
      this.nextEl);
    const related = c.parent ? [chapter(c.parent), ...subChapters(c.parent).filter((x) => x.id !== c.id)] : subChapters(c.id);
    const kids = c.parent ? [...subChapters(c.id), ...related] : related;
    this.el.append(
      h('nav', { class: 'bk-rail', 'aria-label': 'Openings' }, ...GROUPS.flatMap((g) => [h('div', { class: 'bk-rail-head' }, g.short),
        ...CHAPTERS.filter((x) => x.group === g.id).map((x) => h('button', { class: `${x.parent ? 'sub' : ''} ${x.id === c.id ? 'here' : ''}`, 'aria-current': x.id === c.id ? 'page' : undefined, onclick: () => this.actions.open(x.id) }, displayName(x)))])),
      this.panel,
      h('div', { class: 'bk-main' },
        h('div', { class: 'bk-title' }, h('h2', {}, displayName(c)), h('span', { class: 'muted small' }, c.eco), ...this.sides.map((side) => sideTag(side))),
        this.renderKeys(),
        this.renderTable(),
        kids.length ? h('div', { class: 'bk-more' }, h('span', { class: 'muted small' }, 'Tables for'), ...kids.map((x) => h('button', { class: 'chip small', onclick: () => this.actions.open(x.id) }, displayName(x)))) : '',
        h('section', { class: 'bk-notes' }, h('h3', {}, 'The idea of each line'), ...this.columns.map((l, i) => h('div', { class: 'bk-note-box', 'data-col': i },
          h('button', { class: 'bk-note', onclick: () => this.show(l) }, h('b', { class: 'bk-note-n' }, i + 1), h('span', {}, h('b', {}, l.name), ' ', sign(l.cp), h('span', { class: 'bk-note-text' }, l.idea))),
          h('div', { class: 'bk-games', 'data-line': i })))),
        this.renderNamed(),
        signKey()));
    this.cg = Chessground(boardHost, { viewOnly: true, coordinates: false, animation: { duration: 150 } });
    // Keep the opening you are in visible in the list on wide screens.
    const here = this.el.querySelector('.bk-rail .here');
    const rail = here.parentElement;
    rail.scrollTop = here.offsetTop - rail.clientHeight / 2;
  }
}
