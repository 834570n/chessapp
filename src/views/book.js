// The opening book ("All openings" in the Openings tab): a contents page, and for each opening
// a table of its lines in chess notation beside a small board that follows the move you tap.
import { Chessground } from 'chessground';
import { Chess } from 'chess.js';
import { h, clear } from '../ui.js';
import { ICONS } from '../icons.js';
import { GROUPS, displayName } from '../openingMap.js';
import { CHAPTERS, chapter, subChapters, sansOf } from '../bookChapters.js';
import { layout, notation, scoreAt, searchLines, verdict } from '../book.js';
import { openingAt } from '../openings.js';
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
  h('p', {}, 'The verdict is Stockfish 19’s, for the position at the end of the line. +1.0 means White stands as well as if a pawn ahead. The moves in the tables are the ones masters play most.'));

// open(id, line) shows an opening's table, on a given line if there is one.
export function bookContents(book, { open }) {
  const search = h('input', { class: 'input', type: 'search', placeholder: 'Name, ECO code or moves (Fried Liver, C57, e4 e5 f4)', 'aria-label': 'Search every opening', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' });
  const body = h('div');
  const contents = () => h('div', { class: 'bk-contents' }, ...GROUPS.map((g) => h('section', { class: 'bk-group' },
    h('h3', {}, g.name),
    ...CHAPTERS.filter((c) => c.group === g.id).map((c) => h('button', { class: `bk-entry ${c.parent ? 'sub' : ''}`, onclick: () => open(c.id) },
      h('span', { class: 'bk-entry-name' }, displayName(c)),
      sign(scoreAt(book, sansOf(c.moves))),
      h('span', { class: 'bk-line-moves' }, notation(sansOf(c.moves))))))));
  const render = () => {
    const q = search.value.trim();
    if (!q) return clear(body).append(contents());
    const found = searchLines(book.named, q);
    clear(body).append(
      h('p', { class: 'muted small' }, found.length ? `${found.length} line${found.length === 1 ? '' : 's'}` : 'Nothing matches. Try part of a name, or the first few moves.'),
      growing(found, FOUND_LIMIT, (l) => lineRow(l, () => open(l.chapter, l), { full: true })));
  };
  search.addEventListener('input', render);
  render();
  return h('div', { class: 'book' }, h('p', { class: 'muted small' }, `Every opening in chess notation: ${CHAPTERS.length} tables and ${book.named.length.toLocaleString('en')} named lines, each with who stands better.`), search, signKey(), body);
}

export class BookPage {
  // actions: open(id), explore(sans), walk (optional: opens the guide for this opening)
  constructor(host, book, id, { line = null, ply = null, names = {}, actions }) {
    this.book = book;
    this.chapter = chapter(id);
    this.names = names;
    this.actions = actions;
    const { columns, named } = book.chapters.get(id);
    this.columns = columns;
    this.named = named;
    this.table = layout(columns);
    this.start = sansOf(this.chapter.moves).length;
    this.orientation = this.chapter.focus === 'black' ? 'black' : 'white';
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
  }

  destroy() {
    window.removeEventListener('keydown', this.keyHandler);
    if (this.cg) this.cg.destroy();
  }

  step(by) { this.show(this.line, Math.max(0, Math.min(this.line.sans.length, this.ply + by))); }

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
    this.cg.set({ fen: at.fen, orientation: this.orientation, turnColor: turn, lastMove: at.lastMove, check: /[+#]$/.test(line.sans[ply - 1] || '') });
    this.renderInfo();
    this.mark();
  }

  renderInfo() {
    const { line, ply } = this;
    const col = this.columns.indexOf(line);
    const atStart = ply <= this.start && col >= 0;
    const done = ply === line.sans.length;
    const here = scoreAt(this.book, line.sans.slice(0, ply));
    const v = verdict(here ?? line.cp);
    const opening = openingAt(this.names, this.nodes.slice(0, ply + 1));
    const title = atStart ? displayName(this.chapter) : done ? (col >= 0 ? line.name : shortName(line.name)) : opening ? shortName(opening.name) : displayName(this.chapter);
    const share = Math.max(3, Math.min(97, 50 + 50 * Math.tanh((here ?? line.cp) / 300)));
    clear(this.infoEl).append(
      h('div', { class: 'bk-now muted small' }, ply ? notation(line.sans.slice(0, ply), ply - 1) : 'Start', col >= 0 ? ` · line ${col + 1}` : ''),
      h('h3', {}, title),
      h('div', { class: `bk-verdict ${v.side}` }, h('b', {}, v.sign), ` ${v.text} `, h('span', { class: 'muted' }, v.score)),
      h('div', { class: 'bk-bar', 'aria-hidden': 'true' }, h('i', { style: { width: `${share}%` } })),
      here === null ? h('div', { class: 'muted small' }, 'At the end of this line') : '',
      h('p', {}, atStart || !line.idea ? this.chapter.idea : line.idea));
  }

  // Highlights the current move, its column and its row in the lists.
  mark() {
    const col = this.columns.indexOf(this.line);
    for (const el of this.el.querySelectorAll('.on')) el.classList.remove('on');
    if (col < 0) { this.rows?.get(this.line)?.classList.add('on'); return; }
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
    this.rows = new Map();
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

  render() {
    const c = this.chapter;
    const btn = (title, icon, onclick) => h('button', { class: 'btn icon', title, 'aria-label': title, onclick, html: ICONS[icon] });
    const boardHost = h('div', { class: 'bk-board' });
    // On a phone the board is small; tap it to make it full width and back.
    const boardBox = h('button', { class: 'bk-board-box', 'aria-label': 'Make the board larger or smaller', onclick: () => { this.panel.classList.toggle('large'); this.cg.redrawAll(); } }, boardHost);
    this.infoEl = h('div', { class: 'bk-info', 'aria-live': 'polite' });
    this.panel = h('div', { class: 'bk-panel' }, boardBox, this.infoEl,
      h('div', { class: 'nav' }, btn('Start', 'first', () => this.show(this.line, 0)), btn('Back', 'prev', () => this.step(-1)), btn('Forward', 'next', () => this.step(1)),
        btn('End of line', 'last', () => this.show(this.line)), btn('Flip board', 'flip', () => { this.orientation = this.orientation === 'white' ? 'black' : 'white'; this.show(this.line, this.ply); }),
        h('button', { class: 'btn', title: 'Open these moves on the free board', onclick: () => this.actions.explore(this.line, this.ply) }, 'Explore')));
    const related = c.parent ? [chapter(c.parent), ...subChapters(c.parent).filter((x) => x.id !== c.id)] : subChapters(c.id);
    const kids = c.parent ? [...subChapters(c.id), ...related] : related;
    this.el.append(
      h('nav', { class: 'bk-rail', 'aria-label': 'Openings' }, ...GROUPS.flatMap((g) => [h('div', { class: 'bk-rail-head' }, g.short),
        ...CHAPTERS.filter((x) => x.group === g.id).map((x) => h('button', { class: `${x.parent ? 'sub' : ''} ${x.id === c.id ? 'here' : ''}`, 'aria-current': x.id === c.id ? 'page' : undefined, onclick: () => this.actions.open(x.id) }, displayName(x)))])),
      this.panel,
      h('div', { class: 'bk-main' },
        h('div', { class: 'bk-title' }, h('h2', {}, displayName(c)), h('span', { class: 'muted small' }, c.eco)),
        this.renderTable(),
        kids.length ? h('div', { class: 'bk-more' }, h('span', { class: 'muted small' }, 'Tables for'), ...kids.map((x) => h('button', { class: 'chip small', onclick: () => this.actions.open(x.id) }, displayName(x)))) : '',
        h('section', { class: 'bk-notes' }, h('h3', {}, 'The idea of each line'), ...this.columns.map((l, i) => h('button', { class: 'bk-note', 'data-col': i, onclick: () => this.show(l) },
          h('b', { class: 'bk-note-n' }, i + 1), h('span', {}, h('b', {}, l.name), ' ', sign(l.cp), h('span', { class: 'bk-note-text' }, l.idea))))),
        this.renderNamed(),
        signKey()));
    this.cg = Chessground(boardHost, { viewOnly: true, coordinates: false, animation: { duration: 150 } });
    // Keep the opening you are in visible in the list on wide screens.
    const here = this.el.querySelector('.bk-rail .here');
    const rail = here.parentElement;
    rail.scrollTop = here.offsetTop - rail.clientHeight / 2;
  }
}
