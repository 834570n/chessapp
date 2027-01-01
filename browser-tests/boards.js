// Finds flaws in how boards are drawn: slivers along an edge, a mark beside its square, lines between squares.
// Looks at the pixels of a picture, since what a browser reports (sizes, places) is right even when what it draws is not:
// Safari once drew a 363px board with slivers that no measurement showed. Returns a list of findings.
//
// Every square has to be one even colour up to its edges, and the squares without a mark the board's two colours.
// For the picture, pieces, arrows and letters are hidden and round corners made square. The middle of an edge is left out:
// the ring of a possible capture comes close to it.
const BARE = 'cg-container > :not(cg-board), cg-board piece, .vision-cover, #toast { visibility: hidden !important; } .board-col { box-shadow: none !important; } .cg-wrap { opacity: 1 !important; } cg-board, cg-container { border-radius: 0 !important; pointer-events: auto !important; }';

export async function boardFlaws(page) {
  if (!await page.locator('cg-board').count() || await page.locator('.term-sheet, .promo-overlay, .menu-list:not(.hidden)').count()) return { seen: 0, flaws: [] };
  const settled = () => page.evaluate(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); }));
  await settled();
  // A font that arrives just now changes the page, and boards follow in the next frame. A real flaw is still there then.
  let covers = await coverFlaws(page);
  if (covers.length) { await page.evaluate(() => document.fonts.ready.then(() => {})); await settled(); covers = await coverFlaws(page); }
  const style = await page.addStyleTag({ content: BARE });
  await settled();
  // A move can be taken back while the picture is made: a square counts as marked if it was before or is after.
  const marks = () => page.evaluate(() => [...document.querySelectorAll('cg-board')].map((b) => { const r = b.getBoundingClientRect(); return [...b.querySelectorAll('square')].map((s) => { const q = s.getBoundingClientRect(); return `${Math.round((q.left - r.left) / q.width)},${Math.round((q.top - r.top) / q.height)}`; }); }));
  const before = await marks();
  const picture = (await page.screenshot()).toString('base64');
  const after = await marks();
  const found = await page.evaluate(read, [picture, after.map((m, i) => [...m, ...(before[i] || [])])]);
  await style.evaluate((el) => el.remove());
  return { seen: found.seen, flaws: [...covers, ...found.flaws] };
}

// What covers a board (anything drawn over its middle in its own box) has to hide all of it and lie exactly on it. So the
// picture has to stay the same when the board is taken away.
async function coverFlaws(page) {
  const { box, flaws } = await page.evaluate(() => {
    for (const board of document.querySelectorAll('.cg-wrap-outer cg-board')) {
      const r = board.getBoundingClientRect();
      const cover = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.cg-wrap-outer > *');
      if (!cover || cover.contains(board) || !cover.parentElement.contains(board) || cover.matches('.fx')) continue;
      const c = cover.getBoundingClientRect();
      const off = Math.max(Math.abs(c.left - r.left), Math.abs(c.top - r.top), Math.abs(c.width - r.width), Math.abs(c.height - r.height));
      return { box: { x: Math.max(0, r.left - 6), y: Math.max(0, r.top - 6), width: r.width + 12, height: r.height + 12 }, flaws: off > 0.05 ? [`${cover.className} is ${off.toFixed(2)}px off its board`] : [] };
    }
    return { box: null, flaws: [] };
  });
  if (!box) return [];
  const shown = await page.screenshot({ clip: box });
  const style = await page.addStyleTag({ content: '.cg-wrap { visibility: hidden !important; } .cg-wrap * { visibility: hidden !important; }' });
  const gone = await page.screenshot({ clip: box });
  await style.evaluate((el) => el.remove());
  return shown.equals(gone) ? flaws : [...flaws, 'the board shows through or beside its cover'];
}

// Runs in the page.
async function read([picture, marks]) {
  const image = await createImageBitmap(new Blob([Uint8Array.from(atob(picture), (c) => c.charCodeAt(0))], { type: 'image/png' }));
  const canvas = document.createElement('canvas');
  canvas.width = image.width; canvas.height = image.height;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  pen.drawImage(image, 0, 0);
  const { data } = pen.getImageData(0, 0, image.width, image.height);
  const colour = (x, y) => { const i = (y * image.width + x) * 4; return [data[i], data[i + 1], data[i + 2]]; };
  const apart = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  const EVEN = 24; // less can't be seen: a browser may blend the outermost pixel a little
  const scale = image.width / innerWidth;
  const bar = document.querySelector('#tabs')?.getBoundingClientRect().top ?? innerHeight;
  const flaws = [];
  let seen = 0;

  for (const [n, board] of [...document.querySelectorAll('cg-board')].entries()) {
    const r = board.getBoundingClientRect();
    if (!board.checkVisibility() || r.left < 1 || r.top < 1 || r.right > innerWidth - 1 || r.bottom > Math.min(bar, innerHeight) - 1) continue;
    if ([[2, 2], [r.width - 2, 2], [2, r.height - 2], [r.width - 2, r.height - 2], [r.width / 2, r.height / 2]].some(([x, y]) => !board.contains(document.elementFromPoint(r.left + x, r.top + y)))) continue; // partly under something
    seen++;
    const size = r.width * scale / 8;
    const marked = new Set(marks[n]);
    // A browser may round where the board starts up or down. Within the board everything must agree with that.
    const flawsFrom = (left, top) => {
      const list = [];
      const [light, dark] = [[], []];
      for (let col = 0; col < 8; col++) for (let row = 0; row < 8; row++) {
        const [x1, x2] = [left + Math.round(col * size), left + Math.round((col + 1) * size) - 1];
        const [y1, y2] = [top + Math.round(row * size), top + Math.round((row + 1) * size) - 1];
        const deep = Math.max(3, Math.round(size * 0.05)); // not past the frame of a king in check
        const name = `column ${col + 1}, row ${row + 1}`;
        for (const part of [0.2, 0.8]) {
          const x = Math.round(x1 + (x2 - x1) * part); const y = Math.round(y1 + (y2 - y1) * part);
          for (const [side, from, to] of [['left', [x1, y], [1, 0]], ['right', [x2, y], [-1, 0]], ['top', [x, y1], [0, 1]], ['bottom', [x, y2], [0, -1]]]) {
            const inside = colour(from[0] + to[0] * deep, from[1] + to[1] * deep);
            for (let d = 0; d < Math.min(deep, 4); d++) if (apart(colour(from[0] + to[0] * d, from[1] + to[1] * d), inside) > EVEN) { list.push(`${name}: another colour ${d + 1}px from its ${side} edge`); break; }
            if (!marked.has(`${col},${row}`)) ((col + row) % 2 ? dark : light).push([inside, name]);
          }
        }
      }
      for (const kind of [light, dark]) for (const [c, name] of kind) if (apart(c, kind[0][0]) > EVEN) list.push(`${name}: not the colour of the other squares`);
      return [...new Set(list)];
    };
    let best = null;
    for (const dx of [0, -1, 1]) for (const dy of [0, -1, 1]) { if (best?.length === 0) break; const list = flawsFrom(Math.round(r.left * scale) + dx, Math.round(r.top * scale) + dy); if (!best || list.length < best.length) best = list; }
    if (best.length) flaws.push(`board of ${r.width.toFixed(1)}px at ${r.left.toFixed(1)}, ${r.top.toFixed(1)}: ${best.length} flaws, such as ${best.slice(0, 2).join('; ')}`);
  }
  return { seen, flaws };
}
