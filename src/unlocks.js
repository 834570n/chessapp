// Things to unlock: board colours, pieces and move sounds to use with any theme. Nothing that was free before
// is locked: every theme keeps its own board and pieces. The choice stays on this device, like the theme.
import { bestBeaten } from './ladder.js';
import { rankOf } from './rewards.js';

const level = (n) => ({ how: `Reach ${rankOf(n).name}`, open: (r) => r.rank.level >= n });
const beat = (elo) => ({ how: `Beat the computer at ${elo}`, open: (r) => bestBeaten(r.data.ladder) >= elo });
const passes = (d, depth) => Object.values(d.exams).some((e) => (e.passes?.length || 0) >= depth);

export const UNLOCKS = [
  { id: 'walnut', kind: 'board', name: 'Walnut', ...level(2) },
  { id: 'stone', kind: 'sound', name: 'Stone', ...level(3) },
  { id: 'harbour', kind: 'board', name: 'Harbour', ...level(4) },
  { id: 'bold', kind: 'pieces', name: 'Bold', ...level(5) },
  { id: 'parchment', kind: 'board', name: 'Parchment', how: 'Pass an opening exam', open: (r) => passes(r.data, 1) },
  { id: 'slate', kind: 'board', name: 'Slate', ...level(7) },
  { id: 'rounded', kind: 'pieces', name: 'Rounded', ...level(9) },
  { id: 'tournament', kind: 'board', name: 'Tournament', ...beat(1000) },
  { id: 'felt', kind: 'sound', name: 'Felt', ...level(11) },
  { id: 'rose', kind: 'board', name: 'Rosewood', ...level(13) },
  { id: 'ember', kind: 'board', name: 'Ember', how: 'Reach all goals in 4 weeks', open: (r) => r.fullWeeks >= 4 },
  { id: 'classic', kind: 'pieces', name: 'Classic', ...level(16) },
  { id: 'marble', kind: 'board', name: 'Marble', ...beat(1500) },
  { id: 'glass', kind: 'sound', name: 'Glass', ...level(18) },
  { id: 'midnight', kind: 'board', name: 'Midnight', ...level(21) },
  { id: 'pixel', kind: 'pieces', name: 'Pixel', ...level(23) },
  { id: 'gold', kind: 'board', name: 'Gold', ...beat(2000) },
  { id: 'crown', kind: 'board', name: 'Crown', how: 'Master an opening: pass its third exam', open: (r) => passes(r.data, 3) },
];
export const unlockState = (r) => UNLOCKS.map(({ open, ...u }) => ({ ...u, open: open(r) }));
