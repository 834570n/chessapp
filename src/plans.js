// Training plans: the order in which lines are learned. A plan is a list of stages; a stage names openings and
// the groups of lines in them, so the first answers to everything you meet often come before the depths of
// any one opening. How often each opening comes up was counted in club games (README, "The training plan").
//
// Plans are part of the catalogue, like the openings in path.js. Which one a player follows is their own
// data (src/training.js).
import { PATH, WHOLE_COURSE, unit } from './path.js';

const FIRST = ['Start here', 'Early attacks and tricks', 'Punish early mistakes', 'Tricks', 'When White does something else', 'Tricks and mistakes', 'Tricks and other systems'];

// The Italian's trap lines, by guide.
export const TRAPS = ['friedliver', 'evans', 'dubov'];
const start = (unit, most) => ({ unit, groups: ['Start here'], ...(most ? { most } : {}) });

// steps: {unit, guide, groups, traps, most}, in teaching order: the lines of an opening, or of one guide
// in it, that are in one of the groups. Without `groups`, all of them; `traps: false` leaves the
// trap lines out; with `most`, only that many, and the others wait for a later stage.
const ITALIAN_KID = [
  {
    id: 'basics', name: 'Fundamentals', about: 'How the Italian starts, for both colours, and one answer to everything else you meet often.',
    steps: [
      { ...start('italian'), traps: false },
      { unit: 'italianblack', groups: ['Start here'] },
      { unit: 'italianblack', groups: ['Early attacks and tricks'], most: 4 },
      start('kid', 1), start('london', 1), start('blackopen', 1),
      start('scandinavian', 1), start('sicilian', 1), start('french', 1), start('carokann', 1),
    ],
  },
  {
    id: 'italian', name: 'Common Italian lines', about: 'What opponents usually play in the Italian, as White and as Black.',
    steps: [
      { unit: 'italian', groups: ['Main lines'], traps: false, most: 7 },
      { unit: 'italian', groups: ['Punish early mistakes'], traps: false, most: 6 },
      { unit: 'italian', groups: ['Next steps'], traps: false, most: 3 },
      { unit: 'italianblack', groups: ['Next steps'] },
    ],
  },
  {
    id: 'traps', name: 'Trap lines', about: 'The Evans Gambit, the Fried Liver and Dubov’s gambit: the traps, and what to do when Black avoids them.',
    steps: [
      { unit: 'italian', guide: 'evans', groups: ['Start here', 'Main lines', 'Traps and warnings'], most: 6 },
      { unit: 'italian', guide: 'friedliver', groups: ['Start here', 'The trap'], most: 5 },
      { unit: 'italian', guide: 'friedliver', groups: ['If Black avoids it'], most: 3 },
      { unit: 'italian', guide: 'dubov', groups: ['Start here', 'The trap'], most: 4 },
      { unit: 'italian', guide: 'dubov', groups: ['If Black avoids it'], most: 2 },
    ],
  },
  {
    id: 'black', name: 'Ready as Black', about: 'One sound answer to each of White’s usual openings.',
    steps: [
      { unit: 'blackopen', groups: ['Start here'] },
      { unit: 'kid', groups: ['Start here'] },
      { unit: 'london', groups: ['Start here'] },
      { unit: 'scotch', groups: ['Start here'] },
      { unit: 'ruy', groups: ['Start here'] },
      { unit: 'blackother', groups: ['Start here'] },
    ],
  },
  {
    id: 'white', name: 'Ready as White', about: 'One sound answer to each reply to 1.e4.',
    steps: [
      { unit: 'scandinavian', groups: ['Start here'] },
      { unit: 'sicilian', groups: ['Start here'] },
      { unit: 'french', groups: ['Start here'] },
      { unit: 'carokann', groups: ['Start here'] },
      { unit: 'whiteopen', groups: ['Start here'] },
      { unit: 'whiteother', groups: ['Start here'] },
    ],
  },
  {
    id: 'common', name: 'Common replies', about: 'The other moves you will often meet in each opening, and a simple answer to each.',
    steps: WHOLE_COURSE.map((id) => ({ unit: id, groups: ['Main lines'], traps: false })),
  },
  {
    id: 'punish', name: 'Punish mistakes', about: 'The tricks and early mistakes you will meet in every opening.',
    steps: WHOLE_COURSE.map((id) => ({ unit: id, groups: FIRST })),
  },
  {
    id: 'deeper', name: 'Go deeper', about: 'The rest of your lines, opening by opening.',
    // Chapters of your own may be in an opening that the whole course leaves out.
    steps: PATH.map((u) => ({ unit: u.id, ...(u.optional ? { groups: ['From your chapters'] } : {}) })),
  },
];

// Lines someone brought along (importLines.js) come before those of any plan: it is what they came to learn.
export const IMPORT_GROUP = 'Lines you brought in';
export const IMPORTED = { id: 'own', name: 'Your own lines', about: 'The lines you brought in, opening by opening.', optional: true, steps: PATH.map((u) => ({ unit: u.id, imported: true })) };

// Ready-made plans. Their ids are saved with players' progress, so they never change.
export const PLANS = {
  'italian-kid': { name: 'The whole course', about: 'The Italian as White, 1...e5 and the King’s Indian as Black, and an answer to everything else.', stages: ITALIAN_KID },
};

// Pure. The stages of a ready-made plan with openings added to it: how they start comes first, as it is what someone
// has just asked for, and the rest of their lines comes with that of all the others.
export function withAdded(stages, ids) {
  if (!ids.length) return stages;
  const more = { common: { groups: ['Main lines'], traps: false }, punish: { groups: FIRST }, deeper: {} };
  return [
    { id: 'added', name: 'Openings you added', about: 'How each of them starts.', optional: true, steps: ids.map((id) => start(id)) },
    ...stages.map((s) => (more[s.id] ? { ...s, steps: [...s.steps, ...ids.map((id) => ({ unit: id, ...more[s.id] }))] } : s)),
  ];
}

// A plan for the openings someone chose, in the same spirit: a first answer in each, then the rest of the basics,
// then what comes up often, then depth. A stage with nothing in it is left out (`optional`).
export function planFor(openings) {
  const steps = (more = {}) => openings.filter(unit).map((id) => ({ unit: id, ...more }));
  return [
    { id: 'first', name: 'First answers', about: 'One line in each of your openings.', steps: steps({ groups: ['Start here'], traps: false, most: 1 }) },
    { id: 'start', name: 'The basics', about: 'How each of your openings starts.', steps: steps({ groups: ['Start here'] }) },
    { id: 'common', name: 'Common replies', about: 'What you will often meet in your openings, and a simple answer to each.', steps: steps({ groups: ['Main lines'], traps: false }) },
    { id: 'punish', name: 'Punish mistakes', about: 'The tricks and early mistakes to know.', steps: steps({ groups: FIRST }) },
    { id: 'deeper', name: 'Go deeper', about: 'The rest of your lines, opening by opening.', steps: steps() },
  ].map((s) => ({ ...s, optional: true }));
}
