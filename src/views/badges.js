// How a badge shows its level: three bars, filled as far as you have come.
import { h } from '../ui.js';
import { LEVELS } from '../exams.js';
import '../progress.css';

export const pips = (level) => h('span', { class: 'pips', role: 'img', 'aria-label': level ? `Level ${level} of ${LEVELS.length}: ${LEVELS[level - 1].name}` : 'No level yet' },
  ...LEVELS.map((l, i) => h('i', { class: i < level ? 'on' : '' })));
