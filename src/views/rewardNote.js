// What a session brought in, for the last screen of it: experience, a new rank and new achievements. It fills in
// a moment after the screen opens, since everything is worked out from the logs.
import { h, clear } from '../ui.js';
import { newRewards } from '../rewards.js';
import { MILESTONES } from '../milestones.js';
import { celebrate, sound } from '../feel.js';
import '../progress.css';

export function rewardNote() {
  const el = h('p', { class: 'reward-note' }, h('span', {}, ' ')); // keeps its line, so nothing jumps
  newRewards().then(({ gained, rank, up, milestones }) => {
    const got = milestones.filter((m) => m.fresh).map((m) => (MILESTONES.find((x) => x.id === m.id).marks.length > 1 ? `${m.name} ${MILESTONES.find((x) => x.id === m.id).marks[m.reached - 1].toLocaleString('en-US')}` : m.name));
    clear(el).append(gained ? h('b', { class: 'xp' }, `+${gained.toLocaleString('en-US')} XP`) : '',
      h('span', {}, up ? `You are now ${rank.name}!` : `${rank.name}, ${rank.left.toLocaleString('en-US')} to ${rank.next}.`, got.length ? ` New: ${got.length > 2 ? `${got.length} achievements` : got.join(', ')}.` : ''));
    if (up) { celebrate(50); sound('perfect'); }
  }).catch(() => el.remove());
  return el;
}
