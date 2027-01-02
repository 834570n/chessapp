// Inline SVG icons: they look the same on every device, unlike emoji such as ⏮ and ⏭
// (colour emoji on iPhone, empty boxes where the font lacks them).
const svg = (body) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  first: svg('<path d="M6 5v14"/><path d="M18 6l-8 6 8 6z" fill="currentColor"/>'),
  prev: svg('<path d="M16 6l-8 6 8 6z" fill="currentColor"/>'),
  next: svg('<path d="M8 6l8 6-8 6z" fill="currentColor"/>'),
  last: svg('<path d="M18 5v14"/><path d="M6 6l8 6-8 6z" fill="currentColor"/>'),
  flip: svg('<path d="M7 4v15"/><path d="M4 16l3 3 3-3"/><path d="M17 20V5"/><path d="M14 8l3-3 3 3"/>'),
  up: svg('<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/>'),
  down: svg('<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>'),
  star: svg('<path d="M12 3l2.8 5.8 6.3.8-4.6 4.4 1.1 6.3L12 17.3l-5.6 3 1.1-6.3-4.6-4.4 6.3-.8z"/>'),
  more: svg('<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>'),
};

// The app's own icons, in two layers (a: main shape, b: detail, l: lines) that each theme fills
// or outlines in its own way.
const ico = (body, box = '0 0 24 24') => `<svg class="ico" viewBox="${box}" width="26" height="26" aria-hidden="true">${body}</svg>`;
export const APP_ICONS = {
  today: ico('<path class="a" d="M5 17a7 7 0 0 1 14 0z"/><path class="b l" d="M2.5 21h19M12 3v3.4M4.2 6.6l2.3 2.3M19.8 6.6l-2.3 2.3"/>'),
  study: ico('<path class="b l" d="M5 12h5c4 0 3-6.5 8-6.5M10 12c4 0 3 6.5 8 6.5"/><circle class="a" cx="5" cy="12" r="3"/><circle class="a" cx="19" cy="5.5" r="2.7"/><circle class="a" cx="19" cy="18.5" r="2.7"/>'),
  drill: ico('<path class="a" d="M13.8 2.5L4.5 13.6h6.3L9.6 21.5l9.9-11.7h-6.6z"/>'),
  games: ico('<path class="a" d="M9.6 11h4.8c.2 3 1.2 4.7 3.1 6.5H6.5C8.4 15.7 9.4 14 9.6 11z"/><circle class="a" cx="12" cy="6.7" r="3.9"/><path class="b l" d="M5 21h14"/>'),
  library: ico('<rect class="a" x="3" y="4" width="5" height="16.5" rx="1.2"/><rect class="b" x="9.5" y="7" width="4" height="13.5" rx="1.2"/><rect class="a" x="15.2" y="4.5" width="4.6" height="16" rx="1.2" transform="rotate(-10 17.5 20)"/>'),
  flag: ico('<path class="b l" d="M5.5 21V4"/><path class="a" d="M5.5 4.5h12.8l-3 4.3 3 4.2H5.5z"/>'),
  settings: ico('<path class="b l" d="M3 8h18M3 16h18"/><circle class="a" cx="15.5" cy="8" r="3"/><circle class="a" cx="8.5" cy="16" r="3"/>'),
  // The book from the app icon, with the pawn cut out of its cover. Themes colour the cover (.mane) and
  // the outline (.knight); the names are from the first mark, a knight, and every theme uses them.
  brand: ico('<path class="mane" fill-rule="evenodd" d="M160 106H352A16 16 0 0 1 368 122V324H160Q146 324 136 330V130A24 24 0 0 1 160 106ZM252 126A42.9 42.9 0 0 1 276.2 204.1H286.1A9.4 9.4 0 0 1 286.1 222.8H276.2C278.4 250.3 288.3 264.6 302.6 276.7H304.8A13.2 13.2 0 0 1 304.8 303.1H199.2A13.2 13.2 0 0 1 199.2 276.7H201.4C215.7 264.6 225.6 250.3 227.8 222.8H217.9A9.4 9.4 0 0 1 217.9 204.1H227.8A42.9 42.9 0 0 1 252 126Z"/><path class="knight" fill-rule="evenodd" d="M160 80H352A42 42 0 0 1 394 122V412H160A50 50 0 0 1 110 362V130A50 50 0 0 1 160 80ZM160 106H352A16 16 0 0 1 368 122V324H160Q146 324 136 330V130A24 24 0 0 1 160 106ZM160 350H368V386H160A18 18 0 0 1 160 350Z"/>', '82 76 340 340'),
};
