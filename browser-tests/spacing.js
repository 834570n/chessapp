// Finds uneven spacing on the page as it is: boxes side by side that differ in height or whose
// buttons sit at different heights, room left over at the bottom of a box, and gaps between boxes
// of one list that differ. Returns a list of findings, empty when all is well. Runs in the page.
export function spacing() {
  const found = new Set();
  const css = (el) => getComputedStyle(el);
  const rect = (el) => el.getBoundingClientRect();
  const name = (el) => `${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/).join('.')}` : ''} "${el.textContent.trim().replace(/\s+/g, ' ').slice(0, 30)}"`;
  const visible = (el) => css(el).display === 'contents' || (el.checkVisibility({ visibilityProperty: true }) && rect(el).height > 0 && rect(el).width > 0);
  const clear = (c) => /^(transparent|rgba\(.*, 0\)|.*\/ 0\))$/.test(c);
  // Something you can see the edges of.
  const boxed = (el) => { const s = css(el); return !clear(s.backgroundColor) || s.backgroundImage !== 'none' || (parseFloat(s.borderBottomWidth) > 0 && !clear(s.borderBottomColor) && parseFloat(s.borderLeftWidth) > 0) || el.matches('.cg-wrap, svg'); };
  // Where the visible content of an element starts and ends.
  const content = (box) => {
    let top = Infinity; let bottom = -Infinity;
    const add = (r) => { if (r.height > 0 && r.width > 0) { top = Math.min(top, r.top); bottom = Math.max(bottom, r.bottom); } };
    const walk = (el) => {
      for (const n of el.childNodes) {
        if (n.nodeType === 3 && n.data.trim()) { const g = document.createRange(); g.selectNodeContents(n); const s = css(el); const line = parseFloat(s.lineHeight) || Infinity; // a tight line is lower than its letters' box
          for (const r of g.getClientRects()) { const cut = Math.max(0, (r.height - line) / 2); add(new DOMRect(r.left, r.top + cut, r.width, r.height - 2 * cut)); } }
        if (n.nodeType !== 1 || !visible(n) || css(n).position === 'absolute') continue;
        if (boxed(n) || n.matches('input, select, textarea')) add(rect(n));
        else walk(n);
      }
    };
    walk(box);
    return { top, bottom };
  };

  const CARDS = '.card, .row, .focus-card, .bk-card, .sub-chip, .stat, .map-group, .comment, .guide-note, .explorer, .tree, .edit-bar, .coach-card, .engine-panel, .plan-stage';
  for (const box of document.querySelectorAll(`main :is(${CARDS})`)) {
    if (!visible(box) || !boxed(box) || [box, ...box.children].some((e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll|hidden/.test(css(e).overflowY))) continue;
    const r = rect(box); const c = content(box);
    if (!Number.isFinite(c.top)) continue;
    // As high as its neighbour, which has more to say.
    if ([...box.parentElement.children].some((o) => o !== box && o.matches(CARDS) && Math.abs(rect(o).top - r.top) < 2 && content(o).bottom > c.bottom + 2)) continue;
    const s = css(box);
    const above = c.top - r.top - parseFloat(s.borderTopWidth); const below = r.bottom - parseFloat(s.borderBottomWidth) - c.bottom;
    if (Math.abs(below - above) > 8 && !(s.minHeight !== 'auto' && parseFloat(s.minHeight) >= r.height - 1)) found.add(`uneven inside: ${Math.round(above)}px above, ${Math.round(below)}px below, in ${name(box)}`);
  }

  for (const parent of document.querySelectorAll('main, main *')) {
    if (!visible(parent) || parent.closest('.cg-wrap, svg, table, .theme-shot')) continue;
    const kids = [...parent.children].filter((k) => visible(k) && !/absolute|fixed|sticky/.test(css(k).position));
    if (kids.length < 2) continue;
    // Side by side: the same height, with the buttons on one line.
    const cards = kids.filter((k) => k.matches(CARDS) && boxed(k));
    for (const [i, a] of cards.entries()) for (const b of cards.slice(i + 1)) {
      const ra = rect(a); const rb = rect(b);
      if (Math.abs(ra.top - rb.top) > 2 || ra.right > rb.left + 1) continue;
      if (Math.abs(ra.height - rb.height) > 1) found.add(`side by side with different heights (${Math.round(ra.height)} and ${Math.round(rb.height)}px): ${name(a)}, ${name(b)}`);
      const ba = [...a.querySelectorAll('.btn')].pop(); const bb = [...b.querySelectorAll('.btn')].pop();
      if (ba && bb && Math.abs(rect(ba).bottom - rect(bb).bottom) > 1) found.add(`buttons at different heights: ${name(a)}, ${name(b)}`);
    }
    // Buttons and chips in one row: centred on each other.
    if (css(parent).display === 'flex' && /row/.test(css(parent).flexDirection) && parent.matches('.toolbar, .btnrow, .chips, .nav')) {
      for (const [i, a] of kids.entries()) {
        const b = kids[i + 1]; if (!b) break;
        const ra = rect(a); const rb = rect(b);
        if (rb.left < ra.right - 1) continue; // the next row
        const d = (ra.top + ra.bottom) / 2 - (rb.top + rb.bottom) / 2;
        if (Math.abs(d) > 2.5) /* some themes draw an edge under their buttons */ found.add(`not on one line (${d.toFixed(1)}px): ${name(a)}, ${name(b)}`);
      }
    }
    // Boxes under each other: one left edge and one right edge, the same gap between all of a kind.
    const gaps = new Map();
    for (const [i, a] of kids.entries()) {
      const b = kids[i + 1]; if (!b || !boxed(a) || !boxed(b)) continue;
      const ra = rect(a); const rb = rect(b);
      if (rb.top < ra.bottom - 1) continue;
      const kind = `${a.className}`.split(' ')[0];
      if (a.matches(CARDS) && b.matches(CARDS) && !a.matches('.today-card') && kind === `${b.className}`.split(' ')[0]) gaps.set(b, rb.top - ra.bottom);
      const off = Math.abs(ra.left - rb.left);
      if (off > 0.6 && off < 13) found.add(`left edges ${off.toFixed(1)}px apart: ${name(a)}, ${name(b)}`);
    }
    const sizes = [...gaps.values()];
    if (sizes.length > 1 && Math.max(...sizes) - Math.min(...sizes) > 2) found.add(`gaps from ${Math.round(Math.min(...sizes))} to ${Math.round(Math.max(...sizes))}px in ${name(parent)}`);
    // Rhythm of the page: no two blocks of it touch, and none is left far from the next.
    if (parent.tagName === 'MAIN') for (const [i, a] of kids.entries()) {
      const b = kids[i + 1]; if (!b) break;
      const gap = content({ childNodes: [b] }).top - content({ childNodes: [a] }).bottom;
      if (a.matches('.today-card') || b.querySelector('.empty') || b.matches('.empty')) continue; // a torn edge, and a message in the middle of an empty page
      if (gap > 24 || (gap >= 0 && gap < 5)) found.add(`${Math.round(gap)}px between ${name(a)} and ${name(b)}`);
    }
  }
  // The board stands in the middle of the buttons under it.
  for (const col of document.querySelectorAll('main .board-col')) {
    const board = col.querySelector('.cg-wrap'); const nav = col.querySelector('.nav');
    if (!board || !nav || !visible(nav) || col.querySelector('.evalbar.on') || rect(nav).top < rect(board).bottom - 1) continue;
    const b = rect(board); const n = rect(nav);
    if (Math.abs((b.left - n.left) - (n.right - b.right)) > 8) found.add(`the board is ${Math.round(b.left - n.left)}px in from the left of its buttons and ${Math.round(n.right - b.right)}px from the right`);
  }
  return [...found];
}
