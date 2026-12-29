// The artwork of a look: scene(look, place) gives SVG for a place in the app, or null when the
// look has none. All of it is drawn here, so it needs no files and works offline.
import { bishop, knight, pawn, queen, rook } from './cast.js';
import { pixelPiece } from '../themes/pixelPieces.js';
import helmUrl from './files/helm.svg';

const at = (x, y, s, body, cls = '') => `<g transform="translate(${x} ${y}) scale(${s})"><g class="${cls}">${body}</g></g>`;
const svg = (w, h, body, extra = '') => `<svg viewBox="0 0 ${w} ${h}" ${extra} fill="none">${body}</svg>`;
const star = (x, y, r, c = 'currentColor', w = 3.4) => `<g stroke="${c}" stroke-width="${w}" stroke-linecap="round" transform="translate(${x} ${y})">${[0, 45, 90, 135].map((a) => `<path transform="rotate(${a + 10})" d="M0 -${r}V${r}"/>`).join('')}</g>`;
const spark = (x, y, r, fill, ink) => `<path transform="translate(${x} ${y})" d="M0 -${r}C${r * 0.15} -${r * 0.25} ${r * 0.25} -${r * 0.15} ${r} 0C${r * 0.25} ${r * 0.15} ${r * 0.15} ${r * 0.25} 0 ${r}C-${r * 0.15} ${r * 0.25} -${r * 0.25} ${r * 0.15} -${r} 0C-${r * 0.25} -${r * 0.15} -${r * 0.15} -${r * 0.25} 0 -${r}Z" fill="${fill}" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>`;
const curl = (d, c = 'currentColor', w = 3.4) => `<path d="${d}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;

// ---- Block party ---------------------------------------------------------------------------
const K = '#14120f';
const blocks = {
  today: () => svg(190, 170, `<circle cx="120" cy="82" r="66" fill="#ff5c95" stroke="${K}" stroke-width="3.4"/>
    ${star(24, 34, 11, K)}${curl('M158 14C168 4 178 14 168 22C158 30 160 40 172 36', K)}
    ${at(74, 6, 1.02, knight({ skin: '#fffaf0', dark: '#e6dcc6', trim: '#8a63ff', shoe: '#8a63ff', mane: '#c8f435' }), 'bob')}${at(2, 56, 0.72, pawn({ skin: '#c8f435', dark: '#a5cf1f', trim: '#fffaf0', shoe: K, cheek: '#ff5c95' }, { arms: 'wave' }), 'bob late')}`),
  done: () => svg(190, 170, `<circle cx="110" cy="82" r="66" fill="#8a63ff" stroke="${K}" stroke-width="3.4"/>${spark(26, 40, 14, '#ffd21f', K)}${spark(176, 30, 11, '#c8f435', K)}
    ${at(50, 6, 1.02, queen({ skin: '#ffb0cf', dark: '#f187b1', trim: '#ffd21f', shoe: K }), 'jump')}`),
  cheer: () => pose(pawn({ skin: '#c8f435', dark: '#a5cf1f', trim: '#ff5c95', shoe: K, cheek: '#ff5c95' }, { mood: 'grin', arms: 'up' })),
  idle: () => pose(rook({ skin: '#ff5c95', dark: '#dd3b76', trim: '#ffd21f', shoe: K, cheek: '#ffc1d8' })),
};
const pose = (who) => svg(136, 166, at(8, 10, 1, who, 'bob'));

// ---- Corner cafe ---------------------------------------------------------------------------
const C = { ink: '#191817', skin: '#f6c95c', dark: '#e0ab35', trim: '#f2614d', shoe: '#f2614d', glove: '#fbf3e0', cheek: '#f2614d', w: 3 };
const cup = `<g stroke="${C.ink}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path d="M0 0H34L30 26H4Z" fill="#fbf3e0"/><path d="M33 5C44 4 43 18 31 17" fill="none"/><path d="M10 -6C6 -12 14 -14 10 -21M21 -6C17 -12 25 -14 21 -21" fill="none"/></g>`;
const tree = (x, y, s, c) => at(x, y, s, `<g stroke="${C.ink}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path d="M0 0C-2 -18 -1 -30 0 -44M0 -20L-12 -32M0 -26L10 -36" fill="none"/><path d="M-20 -34C-34 -36 -32 -54 -20 -54C-20 -70 0 -74 6 -62C20 -68 32 -52 22 -42C24 -32 10 -28 4 -36C-2 -28 -16 -26 -20 -34Z" fill="${c}"/></g>`);
const cafe = {
  today: () => svg(200, 170, `<path d="M0 170C16 118 60 96 108 100C156 104 186 130 200 170Z" fill="#a9bfb2"/>${tree(28, 136, 0.9, '#f2614d')}${tree(184, 132, 1.05, '#f2614d')}
    ${at(66, 8, 1.02, knight({ ...C, mane: '#7f7bf5' }), 'bob')}
    ${at(20, 96, 0.48, bishop({ ...C, skin: '#aee4ee', dark: '#80c6d3', trim: '#7f7bf5', shoe: '#7f7bf5' }), 'bob late')}${at(156, 134, 0.62, cup)}`),
  done: () => svg(200, 170, `<path d="M0 170C16 118 60 96 108 100C156 104 186 130 200 170Z" fill="#a9bfb2"/>${tree(30, 136, 0.9, '#f2614d')}${at(50, 8, 1.02, pawn(C, { mood: 'grin', arms: 'up' }), 'jump')}${at(150, 134, 0.7, cup)}`),
  cheer: () => pose(pawn(C, { mood: 'grin', arms: 'up' })),
  idle: () => pose(rook({ ...C, skin: '#aee4ee', dark: '#80c6d3', trim: '#7f7bf5', shoe: '#7f7bf5' })),
};

// ---- Back yard -----------------------------------------------------------------------------
const Y = { ink: '#2b2622', skin: '#fdf6e2', dark: '#e8dcc0', trim: '#f0703f', shoe: '#8a5a34', glove: '#fdf6e2', cheek: '#f7a58c', w: 2.4 };
const daisy = (x, y, c = '#fff') => `<g transform="translate(${x} ${y})" stroke="#2b2622" stroke-width="1.6"><path d="M0 4C1 9 0 13 -1 17" fill="none"/>${[0, 72, 144, 216, 288].map((a) => `<ellipse transform="rotate(${a})" cx="0" cy="-4.5" rx="2.8" ry="3.8" fill="${c}"/>`).join('')}<circle r="2.5" fill="#ffc93f"/></g>`;
const grass = (x, y) => `<path d="M${x} ${y}l-3 -8M${x + 4} ${y}l0 -10M${x + 8} ${y}l4 -8" stroke="#4d7a2b" stroke-width="2.2" stroke-linecap="round"/>`;
const yard = {
  today: () => svg(200, 170, `<path d="M14 40C14 30 28 28 32 34C38 26 52 32 48 42C56 42 56 52 46 52H18C8 52 6 42 14 40Z" fill="#fff" stroke="#2b2622" stroke-width="2.2"/>
    ${at(82, 12, 1, knight({ ...Y, skin: '#b9c4d0', dark: '#98a6b5', trim: '#f0703f', mane: '#3d3a4a' }), 'bob')}${at(14, 58, 0.7, queen({ ...Y, skin: '#ffc93f', dark: '#eaa91c', trim: '#e85f9b' }), 'bob late')}
    ${daisy(80, 146)}${daisy(188, 142, '#ffb3d6')}${grass(96, 164)}${grass(4, 166)}`),
  done: () => svg(200, 170, `${at(96, 26, 0.86, rook({ ...Y, skin: '#f0703f', dark: '#d4552a', trim: '#ffc93f' }), 'jump')}${at(12, 40, 0.82, pawn(Y, { mood: 'grin', arms: 'up' }), 'jump late')}${daisy(100, 150)}${grass(184, 164)}`),
};

yard.cheer = () => pose(queen({ ...Y, skin: '#ffc93f', dark: '#eaa91c', trim: '#e85f9b' }));
yard.idle = () => pose(rook({ ...Y, skin: '#f0703f', dark: '#d4552a', trim: '#ffc93f' }));

// ---- Handheld ------------------------------------------------------------------------------
const lcd = { fill: '#8f9a70', line: '#1f2417', detail: '#5c6647' };
const sprite = (role, x, y, size) => `<g transform="translate(${x} ${y}) scale(${size / 16})">${pixelPiece(role, lcd).replace(/<\/?svg[^>]*>/g, '')}</g>`;
const handheld = { today: () => svg(200, 170, `<g shape-rendering="crispEdges">${sprite('knight', 62, 6, 136)}${sprite('pawn', -2, 74, 68)}<path d="M0 144H200M0 152H200" stroke="#1f2417" stroke-width="4" stroke-dasharray="4 4"/></g>`) };
handheld.done = () => svg(200, 170, `<g shape-rendering="crispEdges">${sprite('king', 40, 6, 136)}<path d="M0 144H200M0 152H200" stroke="#1f2417" stroke-width="4" stroke-dasharray="4 4"/></g>`);
handheld.cheer = () => svg(136, 136, `<g shape-rendering="crispEdges">${sprite('king', 0, 0, 136)}</g>`);
handheld.idle = () => svg(136, 136, `<g shape-rendering="crispEdges">${sprite('knight', 0, 0, 136)}</g>`);

// ---- Iron knight: the knight himself stands behind the app (themes/knight.css) -----------------
const helm = () => `<img src="${helmUrl}" alt="">`;
const ironKnight = { cheer: helm, idle: helm };

// ---- Light trail --------------------------------------------------------------------------------
// A chess knight drawn in one line of light, and the trail it leaves; the other side answers in orange.
const KNIGHT = 'M66 150H138V138C138 126 130 121 131 106C133 78 126 48 100 34L96 16L82 30C62 36 52 52 42 70L30 90C27 97 33 106 42 105L50 102C58 103 66 98 74 95C74 108 60 116 60 130V138H54V150Z';
const light = (d, c, w = 2.6, cls = '') => `<g fill="none" stroke-linejoin="round" stroke-linecap="round" class="${cls}"><path d="${d}" stroke="${c}" stroke-width="${w * 4.500}" opacity=".1"/><path d="${d}" stroke="${c}" stroke-width="${w * 2.300}" opacity=".22"/><path pathLength="1" class="trail" d="${d}" stroke="${c}" stroke-width="${w}"/><path d="${d}" stroke="#fff" stroke-width="${w * 0.3}" opacity=".8"/></g>`;
const cyan = '#2fe6ff';
const orange = '#ff9632';
const glowKnight = `<path d="${KNIGHT}" fill="#07131a"/>${light(KNIGHT, cyan)}${light('M72 62L80 58', cyan, 2.600)}${light('M100 48C114 62 118 84 114 108', cyan, 1.400)}`;
const neon = {
  today: () => svg(200, 176, `${light('M-22 168H24L42 150H54', cyan, 2)}${light('M200 162H168L156 150H138', cyan, 2)}${light('M206 118H182L170 130V142', orange, 2)}${at(36, -6, 1.040, glowKnight)}`),
  cheer: () => svg(200, 176, `${light('M10 150H54', cyan, 2)}${light('M190 150H138', cyan, 2)}${glowKnight}`),
};
neon.done = neon.today;
neon.idle = neon.cheer;

const LOOKS = { blocks, cafe, knight: ironKnight, neon, yard, handheld };
export function scene(look, place) { return LOOKS[look]?.[place]?.() ?? null; }
