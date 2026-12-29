// Finds text that is hard to read against what is behind it (WCAG AA: 4.5 to 1, or 3 to 1 for
// large text). Returns a list of findings. Runs in the page.
export function contrast() {
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const cache = new Map();
  const rgba = (c) => {
    if (!cache.has(c)) {
      pen.clearRect(0, 0, 1, 1); pen.fillStyle = c; pen.fillRect(0, 0, 1, 1);
      const d = pen.getImageData(0, 0, 1, 1).data;
      cache.set(c, [d[0], d[1], d[2], d[3] / 255]);
    }
    return cache.get(c);
  };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const light = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  // The colours that can be behind an element. A gradient counts when it covers completely.
  const behind = (el) => {
    const layers = [];
    for (let p = el; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      const stops = s.backgroundImage.includes('gradient(') && s.webkitBackgroundClip !== 'text' /* it colours the letters */ ? (s.backgroundImage.match(/(rgba?|color|oklab)\([^()]*\)/g) || []).map(rgba) : [];
      if (stops.length && stops.every((c) => c[3] === 1)) { layers.push(stops); break; }
      const c = rgba(s.backgroundColor);
      if (c[3]) layers.push([c]);
      if (c[3] === 1) break;
    }
    return layers.reverse().reduce((under, layer) => under.flatMap((u) => layer.map((c) => over(c, u))), [rgba(getComputedStyle(document.documentElement).backgroundColor).slice(0, 3).concat(1)]);
  };
  const found = new Set();
  const judge = (el, color, text, s = getComputedStyle(el)) => {
    const px = parseFloat(s.fontSize);
    const need = px >= 24 || (px >= 18.6 && s.fontWeight >= 700) ? 3 : 4.5;
    let alpha = 1;
    for (let p = el; p; p = p.parentElement) alpha *= Number(getComputedStyle(p).opacity);
    const worst = Math.min(...behind(el).map((b) => { const c = rgba(color); return ratio(over([c[0], c[1], c[2], c[3] * alpha], b), b); }));
    if (worst < need - 0.05) found.add(`hard to read (${worst.toFixed(1)}): "${text.trim().replace(/\s+/g, ' ').slice(0, 40)}" in ${el.tagName.toLowerCase()}.${el.className} < .${el.parentElement?.className}`);
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement;
    if (!walker.currentNode.data.trim() || el.closest('.cg-wrap, script, style, :disabled, .theme-shot, #toast, .path-row.paused') || !el.checkVisibility({ visibilityProperty: true })) continue;
    judge(el, getComputedStyle(el).color, walker.currentNode.data);
  }
  for (const el of document.querySelectorAll('input[placeholder]')) if (el.checkVisibility() && !el.value) judge(el, getComputedStyle(el, '::placeholder').color, el.placeholder);
  return [...found];
}
