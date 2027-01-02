// The ladder: who you play next, and every opponent you have beaten (src/ladder.js). The games are played in
// views/practice.js.
import { h, clear } from '../ui.js';
import { getSetting } from '../db.js';
import { RUNGS, STEP, TOP, bestBeaten, ladderTotals, loadLadder, nextRung, nextSide } from '../ladder.js';
import { alsoRow } from './alsoRow.js';
import '../progress.css';

export function ladderView(root, params, navigate) {
  let destroyed = false;
  async function show() {
    const [ladder, saved] = [await loadLadder(), await getSetting('practiceGame', null)];
    if (destroyed) return;
    const next = nextRung(ladder);
    const best = bestBeaten(ladder);
    const side = nextSide(ladder);
    const t = ladderTotals(ladder);
    let elo = next;
    const blind = h('input', { type: 'checkbox' });
    const title = h('h2', {});
    const text = h('p', {});
    const start = h('button', { class: 'btn accent big', onclick: () => navigate('play', { ladder: { elo, next, side, blind: blind.checked } }) });
    const rungs = h('div', { class: 'rungs', role: 'radiogroup', 'aria-label': 'Opponent' }, ...RUNGS.map((n) => {
      const won = !!ladder[n]?.won;
      return h('button', { class: `rung ${won ? 'won' : ''} ${n === next ? 'next' : ''}`, role: 'radio', 'data-elo': n, disabled: n > next, 'aria-label': `${n}${won ? ', beaten' : n > next ? ', not open yet' : ''}`, onclick: () => { elo = n; choose(); } }, String(n));
    }));
    function choose() {
      for (const b of rungs.children) b.setAttribute('aria-checked', String(Number(b.dataset.elo) === elo));
      title.textContent = elo === next ? `Next opponent: ${elo}` : `Play ${elo} again`;
      text.textContent = elo !== next ? 'A win here counts, but the ladder only goes up from your next opponent.' : best >= TOP ? 'You have beaten every opponent.' : `Win, and the one after that is ${elo + STEP}. Lose, and nothing changes.`;
      start.textContent = `Play as ${side === 'white' ? 'White' : 'Black'}`;
    }
    choose();
    const stat = (n, label) => h('div', { class: 'stat' }, h('b', {}, String(n)), h('span', {}, label));
    clear(root).append(
      h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: () => navigate(params.back || 'drill') }, params.back === 'today' ? '‹ Today' : params.back === 'progress' ? '‹ Progress' : '‹ Drill')),
      h('div', { class: 'section-head' }, h('h2', {}, 'Play the computer'), h('p', { class: 'section-idea' }, 'Climb the ladder: beat the computer and it gets 100 points stronger.')),
      saved?.sans?.length && saved.ladder ? h('div', { class: 'card' }, h('h2', {}, `Unfinished game against ${saved.ladder}`), h('div', { class: 'btnrow' }, h('button', { class: 'btn accent', onclick: () => navigate('play', { resume: true }) }, 'Continue'))) : '',
      h('div', { class: 'card ladder-next' }, title, text, h('label', { class: 'small check' }, blind, ' Blindfold: hide the pieces'), h('div', { class: 'btnrow' }, start)),
      h('div', { class: 'card also-card' }, alsoRow('games', 'Practice game', 'Pick an opening, with a coach and hints', { go: () => navigate('play', { back: 'ladder' }) })),
      h('div', { class: 'card' }, h('h2', {}, 'Opponents'), h('p', { class: 'muted small' }, 'Tap one you have beaten to play it again.'), rungs,
        h('div', { class: 'stats four ladder-stats' }, stat(best || '–', 'best win'), stat(t.won, 'won'), stat(t.drawn, 'drawn'), stat(t.lost, 'lost'))),
      h('p', { class: 'muted small' }, 'The numbers are close to Chess.com ratings. They come from how real players of each level choose their moves, so expect them to be off by a hundred or two.'));
    window.scrollTo(0, 0);
  }
  show();
  return { destroy() { destroyed = true; } };
}
