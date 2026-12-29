// The cast: chess pieces with faces, arms and legs, drawn for Off Book. Each one stands on y = 150
// in a box 120 wide, and returns SVG. `p` is the palette of a look: ink (outline), skin, dark (the
// shaded side), trim, glove, shoe, cheek, w (outline width).
const base = { ink: '#141210', skin: '#fff6e0', dark: '#e9d9b8', trim: '#ff5b45', glove: '#fff', shoe: '#ff5b45', cheek: '#ff9d8c', w: 3.4 };
export const palette = (p) => ({ ...base, ...p });

const hose = (d, p) => `<path d="${d}" fill="none" stroke="${p.ink}" stroke-width="${p.w * 1.35}"/>`;
const hand = (x, y, p, turn = 0) => `<g transform="translate(${x} ${y}) rotate(${turn})"><path d="M-6 -4C-8 4 -4 8 1 8C7 8 9 3 7 -2C6 -6 2 -7 0 -6C-1 -10 -6 -9 -6 -4Z" fill="${p.glove}"/><path d="M1 -5C2 -2 1 0 -1 1" fill="none"/></g>`;
const shoe = (x, p, flip) => `<path transform="translate(${x} 150)${flip ? ' scale(-1 1)' : ''}" d="M-6 0C-8 -8 0 -10 4 -8C12 -7 16 -4 16 0Z" fill="${p.shoe}"/>`;
const legs = (p) => `${hose('M48 122C47 130 47 136 46 144', p)}${hose('M72 122C73 130 73 136 74 144', p)}${shoe(45, p, true)}${shoe(75, p)}`;
const eye = (x, y, p, s = 1) => `<g class="blink" style="transform-origin:${x}px ${y}px"><ellipse cx="${x}" cy="${y}" rx="${4 * s}" ry="${6.4 * s}" fill="${p.ink}" stroke="none"/><circle cx="${x + 1.3 * s}" cy="${y - 2.4 * s}" r="${1.6 * s}" fill="#fff" stroke="none"/></g>`;
const cheek = (x, y, p) => `<ellipse cx="${x}" cy="${y}" rx="4.6" ry="3" fill="${p.cheek}" stroke="none"/>`;
const face = (x, y, p, mood = 'smile') => `${eye(x - 8, y, p)}${eye(x + 8, y, p)}${cheek(x - 14, y + 9, p)}${cheek(x + 14, y + 9, p)}${{
  smile: `<path d="M${x - 5} ${y + 9}C${x - 3} ${y + 14} ${x + 3} ${y + 14} ${x + 5} ${y + 9}" fill="none"/>`,
  grin: `<path d="M${x - 7} ${y + 8}C${x - 6} ${y + 18} ${x + 6} ${y + 18} ${x + 7} ${y + 8}Z" fill="${p.ink}"/><path d="M${x - 3} ${y + 14}C${x - 1} ${y + 12} ${x + 2} ${y + 12} ${x + 4} ${y + 13.6}" stroke="${p.trim}" fill="none"/>`,
  hum: `<ellipse cx="${x}" cy="${y + 11}" rx="2.6" ry="3.2" fill="${p.ink}" stroke="none"/>`,
}[mood]}`;
const plinth = (p) => `<rect x="25" y="108" width="70" height="16" rx="7" fill="${p.trim}"/>`;

// arms: 'up', 'hips', 'wave', 'none', or your own SVG.
const armsOf = (kind, y, p) => ({
  up: `${hose(`M42 ${y}C28 ${y - 4} 20 ${y - 16} 17 ${y - 30}`, p)}${hose(`M78 ${y}C92 ${y - 4} 100 ${y - 16} 103 ${y - 30}`, p)}${hand(16, y - 36, p, -10)}${hand(104, y - 36, p, 20)}`,
  wave: `${hose(`M42 ${y}C28 ${y + 2} 24 ${y + 12} 34 ${y + 20}`, p)}${hose(`M78 ${y}C94 ${y - 2} 100 ${y - 14} 102 ${y - 28}`, p)}<g class="wave" style="transform-origin:102px ${y - 26}px">${hand(103, y - 34, p, 20)}</g>`,
  hips: `${hose(`M43 ${y}C24 ${y + 4} 22 ${y + 16} 38 ${y + 22}`, p)}${hose(`M77 ${y}C96 ${y + 4} 98 ${y + 16} 82 ${y + 22}`, p)}`,
  none: '',
}[kind] ?? kind);

const wrap = (p, body, cls = '') => `<g class="${cls}" stroke="${p.ink}" stroke-width="${p.w}" stroke-linecap="round" stroke-linejoin="round">${body}</g>`;

export function pawn(q = {}, { mood = 'smile', arms = 'wave', stand = true } = {}) {
  const p = palette(q);
  return wrap(p, `${stand ? legs(p) : ''}
    <path d="M47 66C48 88 40 98 32 110H88C80 98 72 88 73 66Z" fill="${p.skin}"/><path d="M66 68C66 88 72 98 78 109H88C80 98 72 88 73 66Z" fill="${p.dark}" stroke="none"/><path d="M47 66C48 88 40 98 32 110H88C80 98 72 88 73 66Z" fill="none"/>
    ${plinth(p)}<rect x="38" y="58" width="44" height="11" rx="5.5" fill="${p.trim}"/>
    <circle cx="60" cy="34" r="26" fill="${p.skin}"/><path d="M72 12A26 26 0 0 1 60 60A34 34 0 0 0 72 12Z" fill="${p.dark}" stroke="none"/><circle cx="60" cy="34" r="26" fill="none"/>
    ${face(58, 32, p, mood)}${armsOf(arms, 80, p)}`, 'who');
}

export function rook(q = {}, { mood = 'smile', arms = 'hips', stand = true } = {}) {
  const p = palette(q);
  const top = 'M30 12H44V20H53V12H67V20H76V12H90V34C90 40 82 40 82 46V108H38V46C38 40 30 40 30 34Z';
  return wrap(p, `${stand ? legs(p) : ''}<path d="${top}" fill="${p.skin}"/><path d="M80 12H90V34C90 40 82 40 82 46V108H72V44C72 38 80 38 80 32Z" fill="${p.dark}" stroke="none"/><path d="${top}" fill="none"/>
    <path d="M38 46H82" fill="none"/><path d="M44 94H54M62 88H70M46 88" fill="none" stroke-width="${p.w * 0.7}"/>${plinth(p)}${face(58, 60, p, mood)}${armsOf(arms, 82, p)}`, 'who');
}

export function bishop(q = {}, { mood = 'hum', arms = 'hips', stand = true } = {}) {
  const p = palette(q);
  const mitre = 'M60 8C40 22 32 40 40 58H80C88 40 80 22 60 8Z';
  return wrap(p, `${stand ? legs(p) : ''}<path d="M48 66C48 88 42 98 34 110H86C78 98 72 88 72 66Z" fill="${p.skin}"/><path d="M65 68C66 88 70 98 76 109H86C78 98 72 88 72 66Z" fill="${p.dark}" stroke="none"/><path d="M48 66C48 88 42 98 34 110H86C78 98 72 88 72 66Z" fill="none"/>
    ${plinth(p)}<rect x="38" y="57" width="44" height="11" rx="5.5" fill="${p.trim}"/><path d="${mitre}" fill="${p.skin}"/><path d="M66 13C78 26 78 42 68 57H80C88 40 80 24 66 13Z" fill="${p.dark}" stroke="none"/><path d="${mitre}" fill="none"/>
    <path d="M74 14L64 27" fill="none" stroke-width="${p.w * 1.3}"/><circle cx="60" cy="5" r="5" fill="${p.trim}"/>${face(57, 38, p, mood)}${armsOf(arms, 80, p)}`, 'who');
}

export function queen(q = {}, { mood = 'grin', arms = 'up', stand = true } = {}) {
  const p = palette(q);
  const crown = 'M32 32L26 8L42 20L50 4L60 18L70 4L78 20L94 8L88 32Z';
  return wrap(p, `${stand ? legs(p) : ''}<path d="M46 66C48 88 38 98 30 110H90C82 98 72 88 74 66Z" fill="${p.skin}"/><path d="M66 68C66 88 74 98 80 109H90C82 98 72 88 74 66Z" fill="${p.dark}" stroke="none"/><path d="M46 66C48 88 38 98 30 110H90C82 98 72 88 74 66Z" fill="none"/>
    ${plinth(p)}<path d="M34 32H86C88 50 78 62 60 62C42 62 32 50 34 32Z" fill="${p.skin}"/><path d="M76 32H86C88 50 78 62 60 62C72 58 78 48 76 32Z" fill="${p.dark}" stroke="none"/><path d="M34 32H86C88 50 78 62 60 62C42 62 32 50 34 32Z" fill="none"/>
    <path d="${crown}" fill="${p.trim}"/><rect x="38" y="60" width="44" height="10" rx="5" fill="${p.trim}"/>${face(59, 42, p, mood)}${armsOf(arms, 80, p)}`, 'who');
}

// The knight looks left. mane: its colour.
export function knight(q = {}, { arms = 'none', stand = true, mane, hat = '' } = {}) {
  const p = palette(q);
  const head = 'M36 110C34 92 46 84 54 72C46 76 40 77 33 79C22 82 13 75 15 65C18 52 28 47 33 37C36 28 42 20 52 16L53 3L65 14C84 22 95 42 93 70C92 88 86 98 86 110Z';
  return wrap(p, `${stand ? legs(p) : ''}<path d="M64 12C70 6 80 8 82 16C92 14 100 24 96 32C106 36 108 48 101 54C109 62 106 74 98 77C102 88 96 98 88 98L70 70Z" fill="${mane || p.trim}"/>
    <path d="${head}" fill="${p.skin}"/><path d="M66 15C84 22 95 42 93 70C92 88 86 98 86 110H74C74 94 82 86 82 66C82 44 76 28 62 15Z" fill="${p.dark}" stroke="none"/><path d="${head}" fill="none"/>
    ${plinth(p)}<g class="blink" style="transform-origin:46px 40px"><ellipse cx="46" cy="40" rx="5" ry="7.6" fill="${p.ink}" stroke="none"/><circle cx="44.6" cy="37" r="2" fill="#fff" stroke="none"/></g>
    <path d="M40 27C44 24 49 24 52 27" fill="none"/><ellipse cx="23" cy="63" rx="1.8" ry="2.6" fill="${p.ink}" stroke="none"/><path d="M19 73C26 75 32 73 37 69" fill="none"/>${cheek(43, 60, p)}${hat}${armsOf(arms, 90, p)}`, 'who');
}
