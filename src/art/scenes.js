// The artwork of a look: scene(look, place) gives SVG for a place in the app, or null when the
// look has none. All of it is drawn here, so it needs no files and works offline.
import { bishop, knight, pawn, queen, rook } from './cast.js';
import { pixelPiece } from '../themes/pixelPieces.js';
import lakeUrl from './files/lake.png';
import lakeKnightUrl from './files/lake-knight.png';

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

// ---- Night ronin ---------------------------------------------------------------------------
// A knight in armour: a dark horse's head under a horned helmet, lit from behind.
const slash = (d, c, t = '') => `<path d="${d}" fill="${c}" ${t}/>`;
const ronin = {
  today: () => svg(200, 176, `<defs><radialGradient id="rg"><stop offset="0" stop-color="#ff3b46"/><stop offset=".45" stop-color="#e0212f" stop-opacity=".62"/><stop offset="1" stop-color="#e0212f" stop-opacity="0"/></radialGradient>
      <linearGradient id="rs" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#3b3f55"/><stop offset=".5" stop-color="#191b29"/><stop offset="1" stop-color="#0b0c15"/></linearGradient><linearGradient id="rh" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#d8b36a"/></linearGradient></defs>
    <circle cx="112" cy="92" r="92" fill="url(#rg)"/><circle cx="118" cy="82" r="52" fill="#f2303c"/>
    ${slash('M4 128C40 112 74 92 96 60C84 98 52 126 10 140C24 132 10 134 4 128Z', '#fff')}${slash('M196 40C176 60 168 78 170 104C162 82 166 56 196 40Z', '#fff', 'opacity=".92"')}${slash('M20 40L34 24L31 38L44 34L26 56L29 44Z', '#ff4a52')}${slash('M182 128L198 116L192 134Z', '#ff4a52')}
    <g class="bob slow" stroke-linejoin="round" stroke-linecap="round">
      <path d="M146 56C164 66 172 90 170 116C180 124 184 140 176 152L132 150Z" fill="#c61f2c"/><path d="M158 74C164 92 164 108 158 126M150 70C155 90 154 108 148 130" stroke="#7a0f1b" stroke-width="3" fill="none"/>
      <path d="M62 172C62 150 78 140 86 122C76 128 66 131 56 134C44 137 35 128 38 117C42 104 53 98 60 86C66 74 76 64 92 58L132 54C152 74 160 104 156 132C154 150 148 160 148 172Z" fill="url(#rs)" stroke="#05060c" stroke-width="3"/>
      <path d="M86 122C98 116 108 106 112 94" stroke="#565c7a" stroke-width="2.4" fill="none"/><path d="M42 122C49 125 56 123 62 119" stroke="#6b7293" stroke-width="2.4" fill="none"/><ellipse cx="46" cy="113" rx="2.2" ry="3" fill="#ff4a52"/>
      <path d="M62 92L92 80L90 92L68 98Z" fill="#0a0b13"/><path d="M68 93L89 85L88 90L71 95Z" fill="#ff5a5f"/><path d="M70 93L87 87" stroke="#fff" stroke-width="1.6"/>
      <path d="M64 82C70 58 92 42 116 44C140 46 154 62 156 86C142 78 124 74 108 76C92 77 78 80 64 82Z" fill="#23263a" stroke="#05060c" stroke-width="3"/><path d="M80 74C86 60 98 52 114 51M100 75C102 62 108 54 118 51M124 76C126 66 126 58 122 51" stroke="#4d5474" stroke-width="2.2" fill="none"/>
      <path d="M58 86C78 76 104 72 128 76L126 84C104 80 80 84 62 92Z" fill="#c61f2c" stroke="#05060c" stroke-width="2.6"/><path d="M156 84L172 92L166 100L176 108L164 112L170 122L150 118Z" fill="#23263a" stroke="#05060c" stroke-width="2.6"/><path d="M154 94L166 99M153 105L165 109" stroke="#ff4a52" stroke-width="2"/>
      <path d="M86 74C62 66 50 40 60 8C62 34 74 52 96 60Z" fill="url(#rh)" stroke="#05060c" stroke-width="2.6"/><path d="M98 72C104 48 122 26 150 14C134 34 124 52 118 72Z" fill="url(#rh)" stroke="#05060c" stroke-width="2.6"/><circle cx="96" cy="68" r="9" fill="#ff4a52" stroke="#05060c" stroke-width="2.6"/>
      <path d="M62 172C62 158 70 150 77 141C98 150 128 152 153 145C150 156 148 162 148 172Z" fill="#c61f2c" stroke="#05060c" stroke-width="3"/><path d="M80 150L76 170M98 154L96 172M118 155L118 172M137 153L139 171" stroke="#7a0f1b" stroke-width="2.6"/>
    </g>${slash('M150 158C164 150 182 148 198 152C184 154 172 160 164 170C164 162 158 160 150 158Z', '#fff')}`),
};
ronin.done = ronin.today;
ronin.cheer = () => ronin.today().replace('0 0 200 176', '20 0 170 176').replaceAll('"rg"', '"rg2"').replaceAll('#rg)', '#rg2)').replaceAll('"rs"', '"rs2"').replaceAll('#rs)', '#rs2)').replaceAll('"rh"', '"rh2"').replaceAll('#rh)', '#rh2)');
ronin.idle = ronin.cheer;

// ---- Quiet lake: a pixel picture (scripts/draw-lake.py) --------------------------------------
const lakePicture = `<img src="${lakeUrl}" alt="">`;
const lakeKnight = `<img src="${lakeKnightUrl}" alt="">`;
const lake = { today: () => lakePicture, done: () => lakePicture, cheer: () => lakeKnight, idle: () => lakeKnight };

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

const LOOKS = { blocks, cafe, ronin, lake, yard, handheld };
export function scene(look, place) { return LOOKS[look]?.[place]?.() ?? null; }
