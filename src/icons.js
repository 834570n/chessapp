// Inline SVG icons: they look the same on every device, unlike emoji such as ⏮ and ⏭
// (colour emoji on iPhone, empty boxes where the font lacks them).
const svg = (body) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  first: svg('<path d="M6 5v14"/><path d="M18 6l-8 6 8 6z" fill="currentColor"/>'),
  prev: svg('<path d="M16 6l-8 6 8 6z" fill="currentColor"/>'),
  next: svg('<path d="M8 6l8 6-8 6z" fill="currentColor"/>'),
  last: svg('<path d="M18 5v14"/><path d="M6 6l8 6-8 6z" fill="currentColor"/>'),
  flip: svg('<path d="M7 4v15"/><path d="M4 16l3 3 3-3"/><path d="M17 20V5"/><path d="M14 8l3-3 3 3"/>'),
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
  settings: ico('<path class="b l" d="M3 8h18M3 16h18"/><circle class="a" cx="15.5" cy="8" r="3"/><circle class="a" cx="8.5" cy="16" r="3"/>'),
  brand: ico('<g class="mane"><path d="M324.9 253.3Q375.5 280.9 373.8 320.1Q346 304.1 302.8 311.1Z"/><path d="M319.3 217.5Q391.2 221.6 405.6 262.3Q370.6 257.4 320.4 279.4Z"/><path d="M300.6 186.4Q375.1 159.3 405 193.1Q369.2 202.1 324.8 243.4Z"/><path d="M271.6 164.6Q331.7 110.1 372.5 130.4Q342.3 152.4 315.4 208.4Z"/><path d="M236.6 155.2Q271.4 84 316.4 87.5Q296.8 118.8 293.6 179.4Z"/><path d="M200.6 159.6Q207.2 87.9 248.4 75Q242.3 109.7 262.5 160.7Z"/></g><path class="knight" d="M344 354V250C344 180 304 134 242 130L212 84L196 130C180 146 172 164 158 188L116 236C106 250 110 266 122 276L138 288C154 290 166 278 182 268C206 266 228 256 244 234C240 288 172 292 164 354Z"/><rect class="knight" x="138" y="376" width="240" height="44" rx="14"/>', '88 60 340 370'),
};
