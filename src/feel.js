// How the app answers what you do: sounds made in the browser (no files), a pulse on the board,
// runs of right answers, the score ring at the end, and pages that slide in.
import { h } from './ui.js';
import { dayKey } from './srs.js';
import { look } from './look.js';
import './feel.css';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- Sound -------------------------------------------------------------------------------

const KEY = 'sound';
export function soundOn() { try { return localStorage.getItem(KEY) !== 'off'; } catch (e) { return true; } }
export function setSound(on) { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) { /* it lasts until the app closes */ } }

let ctx = null;
let out = null;
// Browsers only let a page make sound after a tap, so the first one wakes it up.
function audio() {
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctx) return null;
  if (!ctx) {
    // "ambient": other apps' music plays on, and an iPhone's silent switch is respected.
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch (e) { /* not settable */ }
    ctx = new Ctx();
    out = ctx.createGain();
    out.gain.value = 0.5;
    out.connect(ctx.destination);
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}
export function wakeSound() { if (soundOn()) audio(); }

function tone(freq, { at = 0, length = 0.3, gain = 0.2, type = 'sine', to = freq } = {}) {
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const vol = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to !== freq) osc.frequency.exponentialRampToValueAtTime(to, t + length);
  vol.gain.setValueAtTime(0.0001, t);
  vol.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  vol.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(vol).connect(out);
  osc.start(t);
  osc.stop(t + length + 0.02);
}

// A piece put down on wood: a click of noise over a short, falling thump.
let noise = null;
// How the board sounds: wood, or one of the sounds to unlock (unlocks.js).
const TOUCH = { stone: { pitch: 1.75, gain: 0.85, length: 0.05 }, felt: { pitch: 0.62, gain: 0.75, length: 0.12 }, glass: { pitch: 3.1, gain: 0.5, length: 0.22 } };
function knock(basePitch, baseGain, at = 0) {
  const touch = TOUCH[look().sound] || { pitch: 1, gain: 1, length: 0.09 };
  const [pitch, gain] = [basePitch * touch.pitch, baseGain * touch.gain];
  if (!noise) {
    noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.05), ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 6;
  }
  const t = ctx.currentTime + at;
  const src = ctx.createBufferSource();
  const band = ctx.createBiquadFilter();
  const vol = ctx.createGain();
  src.buffer = noise;
  band.type = 'bandpass';
  band.frequency.value = pitch * 6;
  band.Q.value = 0.8;
  vol.gain.value = gain;
  src.connect(band).connect(vol).connect(out);
  src.start(t);
  tone(pitch, { at, length: touch.length, gain: gain * 0.7, type: 'triangle', to: pitch * 0.6 });
}

// Notes that sound well in any order. Each right answer in a row is one step higher.
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
export const note = (step) => 392 * 2 ** (SCALE[Math.min(Math.max(step, 0), SCALE.length - 1)] / 12);
const bell = (freq, at, gain) => { tone(freq, { at, length: 0.5, gain }); tone(freq * 2, { at, length: 0.25, gain: gain * 0.3 }); };

const SOUNDS = {
  move: () => knock(210, 0.5),
  capture: () => { knock(260, 0.6); knock(150, 0.5, 0.045); },
  castle: () => { knock(210, 0.5); knock(190, 0.45, 0.11); },
  check: () => { knock(230, 0.55); tone(660, { at: 0.03, length: 0.16, gain: 0.07, type: 'triangle' }); },
  right: (run) => bell(note(run - 1), 0.05, 0.16),
  wrong: () => tone(196, { length: 0.22, gain: 0.16, type: 'triangle', to: 130 }),
  done: () => [0, 2, 3, 5].forEach((s, i) => bell(note(s), i * 0.09, 0.15)),
  perfect: () => [0, 2, 3, 5, 7, 8].forEach((s, i) => bell(note(s), i * 0.08, 0.15)),
};

// sound('right', 4): the fourth right answer in a row.
export function sound(name, ...args) {
  if (!soundOn() || document.visibilityState === 'hidden') return;
  if (audio()) SOUNDS[name](...args);
}
export const moveKind = (san) => (/[+#]/.test(san) ? 'check' : san.includes('x') ? 'capture' : san.startsWith('O') ? 'castle' : 'move');
export const moveSound = (san) => sound(moveKind(san));

// ---- The board -----------------------------------------------------------------------------

// A pulse on a square: `good` spreads a ring, `bad` also shakes the board. `host` is the board's element.
export function pulse(host, square, side, good) {
  const box = host.closest('.cg-wrap-outer');
  if (!good) navigator.vibrate?.(30);
  if (!box || calm()) return;
  let x = square.charCodeAt(0) - 97;
  let y = 8 - Number(square[1]);
  if (side === 'black') { x = 7 - x; y = 7 - y; }
  const ring = h('i', { class: `fx ${good ? 'good' : 'bad'}`, 'aria-hidden': 'true', style: { left: `calc(var(--board-x, 0px) + var(--board-size, 100%) * ${x / 8})`, top: `calc(var(--board-y, 0px) + var(--board-size, 100%) * ${y / 8})` } });
  ring.addEventListener('animationend', () => ring.remove());
  box.append(ring);
  if (good) return;
  box.classList.remove('shake');
  void box.offsetWidth; // so that a second mistake shakes again
  box.classList.add('shake');
}

// ---- Runs of right answers -------------------------------------------------------------------

// Counts the answers that were right at once, in a row, across a whole session.
export class Run {
  constructor() { this.now = 0; this.best = 0; }
  right() { this.now++; this.best = Math.max(this.best, this.now); return this.now; }
  miss() { this.now = 0; }
  // Shown from three on: before that it is no run.
  badge() { return this.now < 3 ? '' : h('span', { class: `run ${this.now % 5 ? '' : 'big'}` }, `${this.now} in a row`); }
}

// ---- The end of a session ----------------------------------------------------------------------

// A ring that fills up to the share of right answers.
export function scoreRing(right, asked) {
  const part = asked ? right / asked : 1;
  const el = h('div', { class: `ring ${part === 1 ? 'full' : part ? '' : 'none'}`, role: 'img', 'aria-label': `${right} of ${asked} right first time`,
    html: '<svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19"/><circle class="part" cx="22" cy="22" r="19" pathLength="100"/></svg>' });
  el.style.setProperty('--part', Math.round(100 * part));
  el.append(h('b', { 'aria-hidden': 'true' }, part === 1 ? '✓' : `${Math.round(100 * part)}%`));
  return el;
}

// This week, Monday to Sunday: a filled circle for each day with training. `days` is what activeDays gives.
export function weekStrip(days, now = Date.now()) {
  const first = new Date(now);
  first.setDate(first.getDate() - ((first.getDay() + 6) % 7));
  const week = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((name, i) => {
    const d = new Date(first);
    d.setDate(first.getDate() + i);
    const key = dayKey(d.getTime());
    return { name, on: !!days[key], now: key === dayKey(now) };
  });
  return h('div', { class: 'week', role: 'img', 'aria-label': `Days trained this week: ${week.filter((d) => d.on).map((d) => d.name).join(', ') || 'none yet'}` },
    ...week.map((d) => h('span', { class: `${d.on ? 'on' : ''} ${d.now ? 'now' : ''}` }, h('i'), d.name[0])));
}

// Confetti in the theme's own colours, over the whole screen.
export function celebrate(pieces = 36) {
  if (calm()) return;
  const box = h('div', { class: 'confetti', 'aria-hidden': 'true' }, ...Array.from({ length: pieces }, (_, i) => h('i', {
    class: `c${i % 4}`, style: { left: `${(i * 37 + 11) % 100}%`, animationDelay: `${(i * 53) % 420}ms`, animationDuration: `${1100 + ((i * 97) % 800)}ms` } })));
  for (const [i, el] of [...box.children].entries()) { el.style.setProperty('--drift', `${((i * 29) % 90) - 45}px`); el.style.setProperty('--turn', `${360 + ((i * 71) % 540)}deg`); }
  document.body.append(box);
  setTimeout(() => box.remove(), 2400);
}

// ---- Pages --------------------------------------------------------------------------------------

// Lets a new page rise into place. Only after something you did, and only when it is another page:
// a list that redraws itself stays still.
export function smoothPages(main) {
  let touched = 0;
  let page = '';
  const touch = () => { touched = performance.now(); };
  for (const type of ['pointerdown', 'keydown', 'popstate']) window.addEventListener(type, touch, true);
  new MutationObserver((records) => {
    const added = records.flatMap((r) => [...r.addedNodes]).filter((n) => n.nodeType === 1 && n.parentElement === main && !n.matches('.loading'));
    if (!added.length) return;
    const is = [...main.querySelectorAll(':scope > .toolbar, h2, .fc-name')].slice(0, 3).map((e) => e.textContent).join('|');
    const same = is === page;
    page = is;
    if (same || calm() || performance.now() - touched > 1500) return;
    added.forEach((el, i) => {
      el.style.setProperty('--i', Math.min(i, 6));
      const kind = el.querySelector('.cg-wrap-outer') || el.matches('.study-grid') ? 'appear' : 'rise';
      el.classList.add(kind);
      el.addEventListener('animationend', (e) => { if (e.target === el) el.classList.remove(kind); });
    });
  }).observe(main, { childList: true });
}
