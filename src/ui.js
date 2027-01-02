// Tiny DOM helpers (no framework, keeps the offline bundle small).
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false || c === '') continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

// chessground remembers where the board sits on the page and can miss that it moved, so taps
// landed on the wrong square. Measure again at the start of every touch or click (capture
// phase, so before chessground's own handler).
export function remeasureOnTouch(host, cg) {
  const remeasure = () => cg.state.dom.bounds.clear();
  host.addEventListener('mousedown', remeasure, true);
  host.addEventListener('touchstart', remeasure, { capture: true, passive: true });
}

// Shows a scrolling text in whole lines: the height of `text` is cut to as many lines as `box`,
// which holds it, has room for, and the end is in view, or the element current() gives. Runs again when one of `watch` changes size.
export function wholeLines(box, text, watch = [], current = () => null) {
  const fit = () => {
    text.style.maxHeight = '';
    const css = getComputedStyle(box);
    const line = parseFloat(css.lineHeight);
    if (!line) return;
    const room = box.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom);
    text.style.maxHeight = `${Math.max(1, Math.floor(room / line + 0.05)) * line}px`;
    text.scrollTop = text.scrollHeight;
    const el = current();
    if (!el) return;
    const top = Math.round((el.getBoundingClientRect().top - text.getBoundingClientRect().top + text.scrollTop) / line) * line;
    if (top < text.scrollTop) text.scrollTop = top;
  };
  if ('ResizeObserver' in window) { const ro = new ResizeObserver(fit); for (const el of watch) ro.observe(el); }
  return fit;
}

let toastTimer;
export function toast(msg, ms = 2600) {
  let t = document.getElementById('toast');
  if (!t) { t = h('div', { id: 'toast' }); document.body.append(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

export function fmtDate(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function download(filename, text, type = 'application/json') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: filename });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export function pickFile(accept) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, style: { display: 'none' } });
    input.addEventListener('change', async () => {
      const f = input.files[0];
      input.remove();
      resolve(f ? { name: f.name, text: await f.text() } : null);
    });
    document.body.append(input);
    input.click();
  });
}

// "⋯" overflow menu. items: [{label, onclick, danger?, hidden?}]
export function menu(items, { label = 'More actions' } = {}) {
  const list = h('div', { class: 'menu-list hidden', role: 'menu' });
  const btn = h('button', { class: 'btn small icon', title: label, 'aria-label': label, 'aria-haspopup': 'menu', 'aria-expanded': 'false' });
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/></svg>';
  const close = () => {
    list.classList.add('hidden');
    btn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', onKey);
  };
  // A tap outside only closes the menu; it must not also press whatever is underneath.
  const swallow = (e) => { e.preventDefault(); e.stopPropagation(); };
  const outside = (e) => {
    if (wrap.contains(e.target)) return;
    close();
    document.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => document.removeEventListener('click', swallow, { capture: true }), 600);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  btn.addEventListener('click', () => {
    if (!list.classList.contains('hidden')) return close();
    list.classList.remove('hidden');
    // Open toward the side with room: right-aligned by default, left-aligned near the left edge.
    const r = btn.getBoundingClientRect();
    list.classList.toggle('align-left', r.right - list.offsetWidth < 8);
    btn.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', onKey);
  });
  for (const it of items.filter((x) => x && !x.hidden)) {
    list.append(h('button', { class: `menu-item ${it.danger ? 'danger' : ''}`, role: 'menuitem', onclick: () => { close(); it.onclick(); } }, it.label));
  }
  const wrap = h('div', { class: 'menu' }, btn, list);
  return wrap;
}

// How a game ended for you: a flat tile with a letter, so it doesn't depend on seeing its colour.
export function resultMark(score) {
  const [cls, letter, name] = score === 1 ? ['won', 'W', 'Won'] : score === 0.5 ? ['drawn', 'D', 'Drawn'] : ['lost', 'L', 'Lost'];
  return h('span', { class: `result ${cls}`, role: 'img', 'aria-label': name, title: name }, letter);
}
