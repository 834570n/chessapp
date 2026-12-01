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
