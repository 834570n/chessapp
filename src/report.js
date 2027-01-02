// "Report a problem", in Settings: what someone writes, with the page and position they came from. The app has
// no server yet, so a report opens as a ready-written GitHub issue that the person sends themselves, or is
// copied. Nothing leaves the device before that, and the sheet shows everything that goes along. Issues are
// public, so no user names, games or settings are read.
import { h, toast } from './ui.js';

const ISSUES = 'https://github.com/834570n/chessapp/issues/new';
export const KINDS = ['Wrong move or text', 'Something is broken', 'Idea'];
// Pages that show names of players or accounts: of these only the page and the position are read.
const PERSONAL = new Set(['games', 'mistakes', 'settings', 'library']);
const LONGEST = 2000;

const LETTER = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
// Pure. [[square, 'white knight'], …] as the board part of a FEN.
export function placement(pieces) {
  const at = new Map(pieces.map(([sq, name]) => { const [color, role] = name.split(' '); return [sq, color === 'white' ? LETTER[role].toUpperCase() : LETTER[role]]; }));
  const row = (r) => [...'abcdefgh'].map((f) => at.get(f + r) || '1').join('').replace(/1+/g, (x) => x.length);
  return [8, 7, 6, 5, 4, 3, 2, 1].map(row).join('/');
}

// As it is shown, so that lines under each other stay apart.
const words = (el) => (el?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300);

// Where the person is: {page, title, text, board, side}, read from the screen.
export function whereNow(main, page) {
  const out = { page };
  if (!PERSONAL.has(page)) {
    out.title = [...new Set([words(main.querySelector('.play-title')), words(main.querySelector('h2'))])].filter(Boolean).join(', ');
    out.text = [...main.querySelectorAll('.play-text, .guide-note')].map(words).find(Boolean) || '';
  }
  // The large board; the small ones on cards are pictures. An empty one, or hidden pieces, says nothing.
  const wrap = main.querySelector('.cg-board-host .cg-wrap, .cg-board-host.cg-wrap');
  const pieces = [...(wrap?.querySelectorAll('piece:not(.ghost):not(.fading)') || [])].filter((p) => p.cgKey && p.cgPiece).map((p) => [p.cgKey, p.cgPiece]);
  if (pieces.length) { out.board = placement(pieces); out.side = wrap.classList.contains('orientation-black') ? 'Black' : 'White'; }
  return out;
}

// Reports are written in Settings, so the page someone leaves is kept until then, and the last one with a board.
let left = null;
let played = null;
export function leaving(main, page) {
  if (!page || page === 'settings') return;
  left = whereNow(main, page);
  if (left.board) played = left;
}

// Pure. What goes along with a report, one line each. `place` is the page someone came from, and `last` the last
// one with a board, which may be the same.
export function details(place, version, last = null) {
  const lines = ({ page, title, text, board, side }, name) => [`${name}: ${page}${title ? `, ${title}` : ''}`, text ? `On screen: ${text}` : '', board ? `Position: ${board} (seen from ${side}’s side)` : ''];
  return [...lines(place, 'Page'), ...(last && last !== place ? lines({ ...last, text: '' }, 'Last board') : []), `Version: ${version}`].filter(Boolean);
}

// Pure. {title, body} of the issue.
export function issue(kind, message, lines) {
  const said = message.trim();
  const first = said.split('\n')[0];
  return { title: `${kind}: ${first.length > 70 ? `${first.slice(0, 69)}…` : first}`, body: `${said}\n\n---\n${lines.map((l) => `- ${l}`).join('\n')}` };
}
export const issueLink = ({ title, body }) => `${ISSUES}?${new URLSearchParams({ title, body })}`;

export function openReport() {
  if (document.querySelector('.report-box')) return;
  const opener = document.activeElement;
  const lines = details(left || { page: 'settings' }, typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev', played);
  let kind = KINDS[0];
  const kinds = h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'What is it about?' }, ...KINDS.map((k) => h('button', {
    class: `chip ${k === kind ? 'active' : ''}`, role: 'radio', 'aria-checked': String(k === kind), onclick: (e) => {
      kind = k;
      for (const b of kinds.children) { const on = b === e.currentTarget; b.classList.toggle('active', on); b.setAttribute('aria-checked', String(on)); }
    },
  }, k)));
  const message = h('textarea', { class: 'input', rows: 4, maxlength: LONGEST, 'aria-label': 'What happened?', placeholder: 'What is wrong, and what did you expect?' });
  const close = () => { sheet.remove(); document.removeEventListener('keydown', onKey, true); opener?.focus?.(); };
  // Before the board's own keys, which would otherwise move the pieces behind the sheet.
  const onKey = (e) => { if (e.key === 'Escape') close(); if (sheet.contains(e.target)) e.stopPropagation(); };
  const report = () => issue(kind, message.value, lines);
  const written = () => { if (message.value.trim()) return true; message.focus(); toast('Write a few words first'); return false; };
  const sheet = h('div', { class: 'term-sheet', onclick: (e) => { if (e.target === sheet && !message.value.trim()) close(); } },
    h('div', { class: 'term-box report-box', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Report a problem' },
      h('h3', {}, 'Report a problem'), kinds, message,
      h('details', { class: 'muted small' }, h('summary', {}, 'Also included: the page and position you came from'), h('ul', {}, ...lines.map((l) => h('li', {}, l)))),
      h('p', { class: 'muted small' }, 'Reports are public on GitHub and need a free account there. You see yours before it is sent. No account? Copy it and send it to whoever gave you the app.'),
      h('div', { class: 'btnrow' },
        h('button', { class: 'btn accent', onclick: () => { if (written()) { window.open(issueLink(report()), '_blank', 'noopener'); close(); } } }, 'Continue on GitHub'),
        h('button', { class: 'btn', onclick: async () => {
          if (!written()) return;
          const { title, body } = report();
          try { await navigator.clipboard.writeText(`${title}\n\n${body}`); toast('Report copied'); close(); } catch (e) { toast('Your browser did not allow copying'); }
        } }, 'Copy'),
        h('button', { class: 'btn', onclick: close }, 'Cancel'))));
  document.body.append(sheet);
  document.addEventListener('keydown', onKey, true);
  message.focus();
}
export const reportOpen = () => !!document.querySelector('.report-box');
