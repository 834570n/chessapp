// What a session brought in, for the last screen of it: experience, a new rank and new achievements. It fills in
// a moment after the screen opens, since everything is worked out from the logs.
import { h, clear, toast } from '../ui.js';
import { newRewards } from '../rewards.js';
import { MILESTONES } from '../milestones.js';
import { celebrate, sound } from '../feel.js';
import '../progress.css';

// `short`: only the experience, to end a line of text with; the rest shows over the page for a moment.
export function rewardNote({ short = false } = {}) {
  const el = short ? h('span', {}) : h('p', { class: 'reward-note' }, h('span', {}, ' ')); // keeps its line, so nothing jumps
  newRewards().then(({ gained, rank, up, milestones }) => {
    const got = milestones.filter((m) => m.fresh).map((m) => (MILESTONES.find((x) => x.id === m.id).marks.length > 1 ? `${m.name} ${MILESTONES.find((x) => x.id === m.id).marks[m.reached - 1].toLocaleString('en-US')}` : m.name));
    const news = got.length ? `New: ${got.length > 2 ? `${got.length} achievements` : got.join(', ')}.` : '';
    if (short) {
      if (gained) el.append(' · ', h('b', { class: 'xp' }, `+${gained.toLocaleString('en-US')} XP`));
      if (el.isConnected && (up || news)) toast([up ? `You are now ${rank.name}!` : '', news].filter(Boolean).join(' '), 4000);
    } else clear(el).append(gained ? h('b', { class: 'xp' }, `+${gained.toLocaleString('en-US')} XP`) : '',
      h('span', {}, up ? `You are now ${rank.name}!` : `${rank.name}, ${rank.left.toLocaleString('en-US')} to ${rank.next}.`, news ? ` ${news}` : ''));
    if (up) { celebrate(50); sound('perfect'); }
  }).catch(() => el.remove());
  return el;
}
