// The theme library. A theme is a CSS file (colours, lettering, shapes) under
// [data-theme="id"], plus the pieces drawn for it. The choice stays on this device, so the phone
// and the computer can look different; index.html applies it before the first paint.
import cburnett from 'chessground/assets/chessground.cburnett.css?raw';
import { pixelPiece } from './pixelPieces.js';
import './blocks.css';
import './cafe.css';
import './ronin.css';
import './lake.css';
import './yard.css';
import './handheld.css';
import './poster.css';
import './transit.css';
import './candy.css';
import './glow.css';
import './neon.css';
import './pixel.css';
import './zen.css';

// pieces: colours of the white and black men; leave it out for the usual ones.
// bar: colour of the browser's own bar on Android and desktop.
export const THEMES = [
  { id: 'blocks', name: 'Block party', about: 'Ink outlines, loud colours and a lively cast', bar: '#fdf7e9',
    pieces: { white: { fill: '#ffffff', line: '#14120f' }, black: { fill: '#14120f', line: '#14120f', detail: '#ffffff' }, width: 1.9 } },
  { id: 'cafe', name: 'Corner café', about: 'Warm blocks of colour on charcoal', bar: '#1f1e1d',
    pieces: { white: { fill: '#fdf5e4', line: '#191817' }, black: { fill: '#2b2a28', line: '#191817', detail: '#fdf5e4' }, width: 1.6 } },
  { id: 'ronin', name: 'Night ronin', about: 'Armour, brush strokes and a red moon', bar: '#0b0d1c',
    pieces: { white: { fill: '#f4efe6', line: '#0a0b14' }, black: { fill: '#15172a', line: '#05060c', detail: '#ff5a5f' }, width: 1.6 } },
  { id: 'lake', name: 'Quiet lake', about: 'A calm pixel morning, pines and still water', bar: '#cfe3da',
    pieces: { white: { fill: '#fffdf3', line: '#4a2a34' }, black: { fill: '#4a2a34', line: '#3a1f28', detail: '#fffdf3' }, width: 1.6 } },
  { id: 'yard', name: 'Back yard', about: 'Drawn by hand, with paper notes and friends', bar: '#a9d3f5',
    pieces: { white: { fill: '#fffaf0', line: '#2b2622' }, black: { fill: '#2b2622', line: '#2b2622', detail: '#fffaf0' }, width: 1.8 } },
  { id: 'handheld', name: 'Handheld', about: 'One green screen, chunky pixels', bar: '#1f2417',
    pieces: { pixel: true, white: { fill: '#e3e8c8', line: '#1f2417', detail: '#a3ad82' }, black: { fill: '#2f3622', line: '#14180e', detail: '#59633f' } } },
  { id: 'poster', name: 'Punk poster', about: 'Loud coral menus, calm teal boards', bar: '#ff4e3a',
    pieces: { white: { fill: '#fff8e7', line: '#10100f' }, black: { fill: '#10100f', line: '#10100f', detail: '#fff8e7' }, width: 1.7 } },
  { id: 'neon', name: 'Neon grid', about: 'Black glass and light trails, cyan against orange', bar: '#02060d',
    pieces: { white: { fill: '#0a4a5c', line: '#7df9ff' }, black: { fill: '#3d1500', line: '#ff8a1f', detail: '#ffc08a' }, width: 1.8 } },
  { id: 'glow', name: 'Sunset glow', about: 'Dark, with warm light where to look next', bar: '#0d0618',
    pieces: { white: { fill: '#fff3df', line: '#120822' }, black: { fill: '#120822', line: '#120822', detail: '#fff3df' }, width: 1.5 } },
  { id: 'pixel', name: 'Pixel arcade', about: 'An 8-bit cabinet, pixel pieces included', bar: '#1a1c2c',
    pieces: { pixel: true, white: { fill: '#f4f4f4', line: '#1a1c2c', detail: '#94b0c2' }, black: { fill: '#33304f', line: '#0b0c16', detail: '#5d5a86' } } },
  { id: 'candy', name: 'Candy blocks', about: 'Chunky colours and buttons that press down', bar: '#4327f0',
    pieces: { white: { fill: '#ffffff', line: '#1c1147' }, black: { fill: '#1c1147', line: '#1c1147', detail: '#ffffff' }, width: 2 } },
  { id: 'transit', name: 'Transit map', about: 'Light and crisp; every card is a stop', bar: '#eef1f6',
    pieces: { white: { fill: '#ffffff', line: '#0b1b3a' }, black: { fill: '#0b1b3a', line: '#0b1b3a', detail: '#ffffff' }, width: 1.6 } },
  { id: 'zen', name: 'Zen garden', about: 'Raked sand, moss and quiet', bar: '#e3e8dc',
    pieces: { white: { fill: '#fffdf6', line: '#26352b' }, black: { fill: '#26352b', line: '#26352b', detail: '#e9eee2' }, width: 1.4 } },
  { id: 'classic', name: 'Classic', about: 'The dark green look from before', bar: '#1b1d22' },
];
export const DEFAULT_THEME = 'poster';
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
  return drawings.get(`${role} ${side}`)
    .replace('<svg ', `<svg fill="${side === 'black' ? c.fill : 'none'}" `)
    .replace('<g stroke="none">', '<g>') // the balls of the black queen's crown
    .replace(/fill="#000"/g, `fill="${side === 'black' ? c.fill : c.line}"`)
    .replace(/fill="#fff"/g, `fill="${c.fill}"`)
    .replace(/stroke="#000"/g, `stroke="${c.line}"`)
    .replace(/#ececec/g, c.detail)
    .replace(/stroke-width="1\.5"/g, `stroke-width="${pieces.width}"`);
}

// A CSS url() with one piece as this theme draws it.
export function pieceImage(id, role, side) {
  const { pieces } = byId(id);
  return `url("data:image/svg+xml;base64,${btoa(pieces ? drawPiece(pieces, role, side) : drawings.get(`${role} ${side}`))}")`;
}

export function applyTheme(id = currentTheme()) {
  const theme = byId(id);
  document.documentElement.dataset.theme = theme.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.bar);
  let style = document.getElementById('theme-pieces');
  if (!style) { style = document.createElement('style'); style.id = 'theme-pieces'; document.head.append(style); }
  style.textContent = !theme.pieces ? '' : [...drawings.keys()].map((k) => {
    const [role, side] = k.split(' ');
    return `html .cg-wrap piece.${role}.${side}{background-image:${pieceImage(theme.id, role, side)}}`;
  }).join('\n');
}

export function chooseTheme(id) {
  try { localStorage.setItem(KEY, byId(id).id); } catch (e) { /* it lasts until the app closes */ }
  applyTheme(id);
}
