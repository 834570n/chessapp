// Puts the artwork of the current look into the page (scenes.js draws it).
import { h } from '../ui.js';
import { currentTheme } from '../themes/index.js';
import { scene } from './scenes.js';
import './art.css';

// The picture for a place, or '' when this look has none: h() and append() skip an empty text.
export function picture(place, cls = '') {
  const html = scene(currentTheme(), place);
  return html ? h('div', { class: `art art-${place} ${cls}`, 'aria-hidden': 'true', html }) : '';
}

// The signs of the steps of a training day; the looks with artwork show them on coloured tiles.
const sign = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const STEP_SIGNS = {
  reviews: sign('<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5"/>'),
  line: sign('<circle cx="5.5" cy="12" r="2.3"/><circle cx="18.5" cy="5.5" r="2.3"/><circle cx="18.5" cy="18.5" r="2.3"/><path d="M7.8 12h3.4c3 0 2-6.5 5-6.500M11.2 12c3 0 2 6.5 5 6.5"/>'),
  lesson: sign('<path d="M12 6.500C10 4.8 7 4.5 3.5 4.800V18.500C7 18.2 10 18.5 12 20.200C14 18.5 17 18.2 20.5 18.500V4.800C17 4.5 14 4.8 12 6.500ZV20"/>'),
  vision: sign('<path d="M2.500 12C5 7.500 8.300 5.500 12 5.500S19 7.500 21.500 12C19 16.500 15.700 18.500 12 18.500S5 16.500 2.500 12Z"/><circle cx="12" cy="12" r="3"/>'),
  puzzles: sign('<path d="M4 9h4.200a2.3 2.3 0 1 1 3.6 0H16v4.200a2.3 2.3 0 1 1 0 3.600V20H4Z"/>'),
};
