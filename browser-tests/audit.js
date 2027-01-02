// Finds layout mistakes on the page as it is: text that is cut off, overlaps or is hidden behind
// something, buttons that can't be tapped, and scrolling where there is room to show everything.
// Returns a list of findings, empty when all is well. Runs in the page.
export function audit() {
  const BLUR = 38; // iOS blurs this much below the status bar in a home-screen app
  const found = new Set();
  const css = (el) => getComputedStyle(el);
  const name = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).join('.')}` : ''}`;
  const short = (s) => s.trim().replace(/\s+/g, ' ').slice(0, 50);
  const inset = parseFloat(css(document.documentElement).getPropertyValue('--inset-t')) || 0;
  // Where the bar of tabs starts, with a lit tab that rises above it.
  const tabs = { top: Math.min(...[...document.querySelectorAll('#tabs, #tabs button')].map((e) => e.getBoundingClientRect().top)) };
  const overlay = document.querySelector('.term-sheet, .promo-overlay, .menu-list:not(.hidden)');
  const fixed = (el) => el.closest('#tabs, #toast');
  const top = window.scrollY === 0;
  const atEnd = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 1;

  // A phone zooms out when a page is too wide, and innerWidth grows with it: screen.width does not.
  const across = Math.min(innerWidth, screen.width);
  if (document.documentElement.scrollWidth > across + 1) {
    const wide = [...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().right > across + 1).pop();
    found.add(`the page is wider than the screen (${wide ? name(wide) : '?'})`);
  }

  const lines = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const el = node.parentElement;
    if (!node.data.trim() || el.closest('.cg-wrap, script, style, select, textarea') || fixed(el) || !el.checkVisibility({ visibilityProperty: true })) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (let r of range.getClientRects()) {
      if (r.width < 1 || r.height < 1) continue;
      const button = el.closest('button');
      const b = button?.getBoundingClientRect();
      if (b && css(button).borderLeftStyle !== 'none' && (r.left < b.left + 2 || r.right > b.right - 2)) found.add(`text spills out of its button: "${short(node.data)}"`);
      let shown = true;
      let pinned = false;
      for (let p = el; p && p !== document.body; p = p.parentElement) {
        const s = css(p);
        if (s.position === 'sticky' || s.position === 'fixed') pinned = p;
        if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
        const c = p.getBoundingClientRect();
        const scrollsY = /auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1;
        const scrollsX = /auto|scroll/.test(s.overflowX);
        const outY = r.bottom <= c.top + 3 || r.top >= c.bottom - 3;
        const cutY = !outY && (r.top < c.top - 3 || r.bottom > c.bottom + 3);
        // Earlier explanations of a lesson scroll away by design.
        const past = p.classList.contains('feed') && (el.closest('.past') || document.querySelector('.line-newest'));
        if (!past && (cutY || (outY && !scrollsY))) found.add(`cut off: "${short(node.data)}" in ${name(p)}`);
        if (outY || r.left >= c.right || r.right <= c.left) shown = false;
        // Scrolled out of view here: what lies further out doesn't matter.
        if (outY && scrollsY) break;
        if (scrollsX && (r.right > c.right || r.left < c.left)) {
          // Half out of view: only the part inside can lie on top of something.
          const left = Math.max(r.left, c.left);
          r = new DOMRect(left, r.top, Math.max(0, Math.min(r.right, c.right) - left), r.height);
          break;
        }
        if (s.textOverflow === 'ellipsis' && r.right > c.right) r = new DOMRect(r.left, r.top, c.right - r.left, r.height);
        if (!scrollsX && s.textOverflow !== 'ellipsis' && (r.right > c.right + 2 || r.left < c.left - 2)) found.add(`cut off sideways: "${short(node.data)}" in ${name(p)}`);
      }
      if (shown) lines.push({ r, el, pinned, text: short(node.data) });
    }
  }

  if (top) {
    for (const { r, text } of lines) if (inset && r.top < inset + BLUR - 1 && r.bottom > 0) found.add(`in the blurred strip under the status bar: "${text}"`);
    if (!overlay) {
      const seen = lines.filter(({ r }) => r.top < innerHeight);
      seen.forEach((a, i) => { for (const b of seen.slice(i + 1)) {
        if (a.el === b.el || a.pinned !== b.pinned) continue;
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (w > 3 && h > 5) found.add(`overlap: "${a.text}" and "${b.text}"`);
      } });
    }
  }

  // Buttons and fields: what you tap has to be the thing itself.
  for (const el of (overlay || document).querySelectorAll('button, a[href], input, select, textarea, summary')) {
    if (!el.checkVisibility() || fixed(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1) continue;
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const label = `${name(el)} "${short(el.textContent || el.placeholder || '')}"`;
    if (el.placeholder && !el.value && el.tagName === 'INPUT') {
      const pen = document.createElement('canvas').getContext('2d');
      pen.font = css(el).font;
      if (pen.measureText(el.placeholder).width > el.clientWidth - parseFloat(css(el).paddingLeft) - parseFloat(css(el).paddingRight) + 1) found.add(`cut off sideways: hint "${el.placeholder}"`);
    }
    if (!el.matches('.term, [type=checkbox]') && css(el).display !== 'inline' && Math.min(r.width, r.height) < 24) found.add(`too small to tap (${Math.round(r.width)}x${Math.round(r.height)}): ${name(el)}`);
    let hidden = false; // scrolled out of its own scrolling area
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = css(p);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const c = p.getBoundingClientRect();
      if (x < c.left || x > c.right || y < c.top || y > c.bottom) hidden = true;
    }
    if (hidden) continue;
    if (x < 0 || x > innerWidth) { found.add(`off the side of the screen: ${label}`); continue; }
    if (atEnd && r.bottom > tabs.top + 1 && !overlay) { found.add(`behind the tabs: ${label}`); continue; }
    if (!top || y < 0 || y > tabs.top - 2) continue;
    const hit = document.elementFromPoint(x, y);
    if (hit && css(hit).position === 'sticky') continue; // a fixed column of a table
    if (hit && !el.contains(hit) && !hit.contains(el) && !hit.closest('label')?.contains(el)) found.add(`covered by ${name(hit)}: ${label}`);
  }

  // The frame of a board fits the board itself, which is up to 3px smaller than its box.
  const seen = (el) => el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 0;
  for (const wrap of [...document.querySelectorAll('main .cg-wrap')].filter(seen)) {
    const b = wrap.querySelector('cg-container')?.getBoundingClientRect(); if (!b) continue;
    for (const el of [wrap, wrap.parentElement]) {
      const s = css(el); const r = el.getBoundingClientRect();
      const frame = s.boxShadow !== 'none' || parseFloat(s.borderTopWidth) > 0 || parseFloat(s.outlineWidth) > 0 && s.outlineStyle !== 'none';
      if (frame && el.matches('.cg-wrap, .cg-wrap-outer') && Math.max(b.left - r.left, r.right - b.right, b.top - r.top, r.bottom - b.bottom) > 0.4) found.add(`a gap between the board and its frame (${name(el)})`);
    }
  }
  // A button's solid shadow is part of it: it stays clear of the tabs and of the board below.
  const depth = (el) => Math.max(0, ...css(el).boxShadow.split(/,(?![^(]*\))/).map((x) => { const [, y, blur] = (x.match(/-?[\d.]+px/g) || []).map(parseFloat); return blur === 0 && !x.includes('inset') ? y : 0; }).filter(Number.isFinite));
  for (const el of [...document.querySelectorAll('main .btn')].filter(seen)) {
    const end = el.getBoundingClientRect().bottom + depth(el);
    if (el.closest('.play-controls') && document.querySelector('#tabs').checkVisibility() && tabs.top - end < 5) found.add(`too close to the tabs (${(tabs.top - end).toFixed(1)}px): ${name(el)} "${short(el.textContent)}"`);
    const board = el.closest('.toolbar') && document.querySelector('main .play-screen cg-container')?.getBoundingClientRect();
    if (board && board.top > end - 8 && el.getBoundingClientRect().left < board.right && board.top - end < 5) found.add(`too close to the board (${(board.top - end).toFixed(1)}px): ${name(el)} "${short(el.textContent)}"`);
  }

  // Drills, lessons and games: one screen, buttons in view, and no scrolling next to empty space.
  const play = document.querySelector('.play-screen');
  if (play) {
    if (document.documentElement.scrollHeight > innerHeight + 1) found.add('the page scrolls while playing');
    const board = play.querySelector('.cg-wrap').getBoundingClientRect();
    if (board.width < 180 || board.left < 0 || board.right > innerWidth || board.bottom > tabs.top) found.add(`the board does not fit (${Math.round(board.width)}px)`);
    const side = play.querySelector('.side-col');
    const scrollers = [...side.querySelectorAll('*')].filter((e) => /auto|scroll/.test(css(e).overflowY) && e.scrollHeight > e.clientHeight + 1);
    const used = [...side.children].reduce((n, c) => {
      const inner = c.classList.contains('play-text') ? [...c.children].reduce((m, x) => Math.max(m, x.getBoundingClientRect().bottom - c.getBoundingClientRect().top + c.scrollTop), 0) : c.getBoundingClientRect().height;
      return n + Math.min(inner, c.getBoundingClientRect().height);
    }, 0) + 8 * (side.children.length - 1);
    const spare = side.getBoundingClientRect().height - used;
    for (const s of scrollers) {
      // Earlier explanations scroll away by design; the one for the move at hand has to be in view, whole.
      if (s.classList.contains('feed')) {
        const note = [...s.querySelectorAll('.line-note')].filter((n) => n.childElementCount).at(-1).getBoundingClientRect(); const box = s.getBoundingClientRect();
        if (document.querySelector('.line-newest') || (note.top >= box.top - 1 && note.bottom <= box.bottom + 1)) continue;
      }
      found.add(spare > 30 ? `${name(s)} scrolls although ${Math.round(spare)}px are empty` : `NOTE ${name(s)} scrolls (${s.scrollHeight - s.clientHeight}px hidden)`);
    }
  }
  return [...found];
}
