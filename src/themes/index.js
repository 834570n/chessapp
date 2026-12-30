// The theme library. A theme is a CSS file (colours, lettering, shapes) under
// [data-theme="id"], plus the pieces drawn for it. The choice stays on this device, so the phone
// and the computer can look different; index.html applies it before the first paint.
import cburnett from 'chessground/assets/chessground.cburnett.css?raw';
import { pixelPiece } from './pixelPieces.js';
import { drawSet } from './pieceSets.js';
import { h } from '../ui.js';
import './blocks.css';
import './cafe.css';
import './neon.css';
import './handheld.css';
import './poster.css';
import './transit.css';
import './candy.css';
import './glow.css';
import './pixel.css';
import './zen.css';
import './boards.css';
import { look, saveLook } from '../look.js';

// pieces: the set (pieceSets.js), or pixel, and the colours of the white and black men; leave it out for the usual ones.
// bar: colour of the browser's own bar on Android and desktop.
export const THEMES = [
  { id: 'blocks', name: 'Block party', about: 'Ink outlines and loud, solid colours', bar: '#fdf7e9',
    pieces: { set: 'bold', white: { fill: '#ffffff', line: '#14120f', detail: '#14120f' }, black: { fill: '#14120f', line: '#14120f', detail: '#ffffff' }, width: 2.4 } },
  { id: 'cafe', name: 'Corner café', about: 'Warm blocks of colour on charcoal', bar: '#1f1e1d',
    pieces: { set: 'rounded', white: { fill: '#fdf5e4', line: '#191817', shade: '#e6d5b4', detail: '#191817' }, black: { fill: '#2b2a28', line: '#191817', shade: '#4a4742', detail: '#fdf5e4' }, width: 1.8 } },
  { id: 'neon', name: 'Light trail', about: 'Cyan against orange on a floor of light', bar: '#020408',
    pieces: { set: 'bold', white: { fill: '#eafcff', line: '#0fa7c0', detail: '#0b7f93' }, black: { fill: '#0a0f15', line: '#ff9632', detail: '#ffb469' }, width: 2.1 } },
  { id: 'handheld', name: 'Handheld', about: 'One green screen, chunky pixels', bar: '#1f2417',
    pieces: { pixel: true, white: { fill: '#e3e8c8', line: '#1f2417', detail: '#a3ad82' }, black: { fill: '#2f3622', line: '#14180e', detail: '#59633f' } } },
  { id: 'poster', name: 'Punk poster', about: 'Loud coral menus, calm teal boards', bar: '#ff4e3a',
    pieces: { set: 'bold', white: { fill: '#fff8e7', line: '#10100f', detail: '#10100f' }, black: { fill: '#10100f', line: '#10100f', detail: '#fff8e7' }, width: 2.3 } },
  { id: 'glow', name: 'Sunset glow', about: 'Dark, with warm light where to look next', bar: '#0d0618',
    pieces: { set: 'rounded', white: { fill: '#fff3df', line: '#120822', shade: '#f3cfa4', detail: '#120822' }, black: { fill: '#1c0d33', line: '#120822', shade: '#46276e', detail: '#fff3df' }, width: 1.8 } },
  { id: 'pixel', name: 'Pixel arcade', about: 'An 8-bit cabinet, pixel pieces included', bar: '#1a1c2c',
    pieces: { pixel: true, white: { fill: '#f4f4f4', line: '#1a1c2c', detail: '#94b0c2' }, black: { fill: '#33304f', line: '#0b0c16', detail: '#5d5a86' } } },
  { id: 'candy', name: 'Candy blocks', about: 'Chunky colours and buttons that press down', bar: '#4327f0',
    pieces: { set: 'bold', white: { fill: '#ffffff', line: '#1c1147', detail: '#1c1147' }, black: { fill: '#1c1147', line: '#1c1147', detail: '#ffffff' }, width: 2.5 } },
  { id: 'transit', name: 'Transit map', about: 'Light and crisp; every card is a stop', bar: '#eef1f6',
    pieces: { set: 'bold', white: { fill: '#ffffff', line: '#0b1b3a', detail: '#0b1b3a' }, black: { fill: '#0b1b3a', line: '#0b1b3a', detail: '#ffffff' }, width: 2.1 } },
  { id: 'zen', name: 'Zen garden', about: 'Raked sand, moss and quiet', bar: '#e3e8dc',
    pieces: { set: 'rounded', white: { fill: '#fffdf6', line: '#26352b', shade: '#dfe3cd', detail: '#26352b' }, black: { fill: '#26352b', line: '#1c2920', shade: '#465a4c', detail: '#e9eee2' }, width: 1.6 } },
  { id: 'classic', name: 'Classic', about: 'The dark green look from before', bar: '#1b1d22' },
];
export const DEFAULT_THEME = 'blocks';
const KEY = 'theme';
const byId = (id) => THEMES.find((t) => t.id === id) || THEMES.find((t) => t.id === DEFAULT_THEME);

export function currentTheme() {
  let id = null;
  try { id = localStorage.getItem(KEY); } catch (e) { /* storage is off: the default */ }
  return byId(id).id;
}

const drawings = new Map([...cburnett.matchAll(/piece\.(\w+)\.(\w+)\s*{[^}]*?base64,([^'")]+)/g)].map(([, role, side, data]) => [`${role} ${side}`, atob(data)]));

function drawPiece(pieces, role, side) {
  const c = pieces[side];
  if (pieces.pixel) return pixelPiece(role, c);
  return drawSet(pieces.set, role, c, pieces.width);
}

// The pieces to unlock (unlocks.js) are those of a theme, in any other.
const STYLES = { bold: 'blocks', rounded: 'cafe', pixel: 'pixel', classic: 'classic' };
export const styleImage = (style, role, side) => pieceImage(STYLES[style], role, side);
// A piece as you see it on your boards.
export const ownPiece = (role, side) => pieceImage(STYLES[look().pieces] || currentTheme(), role, side);

// A CSS url() with one piece as this theme draws it.
export function pieceImage(id, role, side) {
  const { pieces } = byId(id);
  return `url("data:image/svg+xml;base64,${btoa(pieces ? drawPiece(pieces, role, side) : drawings.get(`${role} ${side}`))}")`;
}

// A button that shows a piece as the current theme draws it, on a light square of its board.
export const pieceButton = (role, side, props) => h('button', { ...props, class: `piece-btn ${props.class || ''}`, style: { backgroundImage: ownPiece(role, side) } });

export function applyTheme(id = currentTheme()) {
  const theme = byId(id);
  document.documentElement.dataset.theme = theme.id;
  const { board, pieces } = look();
  if (board) document.documentElement.dataset.board = board; else delete document.documentElement.dataset.board;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.bar);
  let style = document.getElementById('theme-pieces');
  if (!style) { style = document.createElement('style'); style.id = 'theme-pieces'; document.head.append(style); }
  style.textContent = !theme.pieces && !STYLES[pieces] ? '' : [...drawings.keys()].map((k) => {
    const [role, side] = k.split(' ');
    return `html .cg-wrap piece.${role}.${side}{background-image:${pieceImage(STYLES[pieces] || theme.id, role, side)}}`;
  }).join('\n');
}

export function chooseLook(kind, id) { saveLook(kind, id); applyTheme(); }
export function chooseTheme(id) {
  try { localStorage.setItem(KEY, byId(id).id); } catch (e) { /* it lasts until the app closes */ }
  applyTheme(id);
}
