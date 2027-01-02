// The learning path: which openings to learn and in what order. An opening is started, paused or
// still to come. Started openings give new lines to learn (src/course.js); reviews go on unless an
// opening is paused.
import { isImported } from './importLines.js';
import { ancestors, section } from './openingMap.js';
import { getSetting, setSetting, allChapters, allSrs } from './db.js';
import { loadSectionIndex } from './sectionIndex.js';

// sections: the map sections an opening covers, with everything below them.
// plan: what to do once the opening is over, shown on the position after `moves`.
// optional: another choice for a situation that the whole course (plans.js) has an opening for already. Only who
// picks it learns it.
export const PATH = [
  {
    id: 'italian', side: 'white', name: 'Italian Game', began: 'the Italian Game', when: 'You play 1.e4 and Black answers 1...e5', sections: ['italian'], guide: 'italian',
    first: 'italian:the-pianissimo-4-bc5', // the line a plan begins with: what you will meet most, not a trap or a side line
    plan: {
      moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1 d6 c3', shapes: [['b1', 'd2', 'green'], ['d2', 'f1', 'green'], ['f1', 'g3', 'green'], ['d3', 'd4', 'blue']],
      text: 'Your king is safe and e4 is protected. Bring the last knight to d2, then f1 and g3. Push d4 when your pieces are ready for the centre to open.',
    },
  },
  {
    id: 'londonwhite', side: 'white', optional: true, name: 'London System', began: 'the London System', when: 'You play 1.d4 and 2.Bf4', sections: ['londond5', 'london', 'd4-systems', 'dutch', 'benoni'], guide: 'londonwhite',
    plan: {
      moves: 'd4 d5 Bf4 Nf6 e3 e6 Nf3 Bd6 Bg3 O-O Bd3 c5 c3 Nc6 Nbd2', shapes: [['f3', 'e5', 'green'], ['f2', 'f4', 'blue'], ['d3', 'h7', 'green']],
      text: 'Your centre is solid and every piece is out. Put a knight on e5, support it with the f-pawn, and aim at Black’s king with the bishop on d3.',
    },
  },
  {
    id: 'italianblack', side: 'black', name: 'Italian Game as Black', began: 'the Italian Game or an early queen attack', when: 'White plays 1.e4 and goes for f7', sections: ['italian', 'qh5'], guide: 'italianblack',
    plan: {
      moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6', shapes: [['c5', 'a7', 'green'], ['c8', 'e6', 'blue']],
      text: 'Tuck the bishop away on a7, where White cannot chase it. Then offer a trade with ...Be6, because the c4 bishop is White’s best attacker.',
    },
  },
  {
    id: 'carokannblack', side: 'black', optional: true, name: 'Caro-Kann Defence', began: 'the Caro-Kann', when: 'You answer 1.e4 with 1...c6', sections: ['carokann'], guide: 'carokann',
    plan: {
      moves: 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 Nd7 O-O', shapes: [['c6', 'c5', 'green'], ['f5', null, 'yellow'], ['g8', 'e7', 'blue']],
      text: 'Your bishop is outside the pawns and nothing of yours is weak. Bring out the last pieces and attack d4 with ...c5.',
    },
  },
  {
    id: 'kid', side: 'black', name: 'King’s Indian Defence', began: 'the King’s Indian Defence', when: 'White plays 1.d4 and 2.c4', sections: ['kid'], guide: 'kid',
    plan: {
      moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7', shapes: [['f7', 'f5', 'green'], ['f6', 'd7', 'blue'], ['c4', 'c5', 'red']],
      text: 'The centre is locked, so play on the side where your pawns point: move the f6 knight and push ...f5 at White’s king. White will push c5 on the other side, so every move counts.',
    },
  },
  {
    id: 'qgd', side: 'black', optional: true, name: 'Queen’s Gambit Declined', began: 'the Queen’s Gambit Declined', when: 'You answer 1.d4 with 1...d5 and 2.c4 with 2...e6', sections: ['qg', 'londond5', 'catalan', 'english', 'reti'], guide: 'qgd',
    plan: {
      moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4', shapes: [['f6', 'e4', 'green'], ['d5', 'c4', 'blue'], ['c7', 'c5', 'blue']],
      text: 'Your king is safe and d5 is well protected. Trade a few pieces with ...Ne4, take on c4 when White’s bishop has moved, and push ...c5 or ...e5 to free your game.',
    },
  },
  {
    id: 'london', side: 'black', name: 'Against the London and quiet systems', began: 'the London or another quiet 1.d4 opening', when: 'White plays 1.d4 without 2.c4', sections: ['london', 'jobava', 'trompowsky', 'd4-systems'], guide: 'london',
    plan: {
      moves: 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6 O-O Nh5', shapes: [['h5', 'f4', 'green'], ['e7', 'e5', 'blue']],
      text: 'The same set-up as the King’s Indian. Chase the f4 bishop with your knight, then aim for ...e5 to take your share of the centre.',
    },
  },
  {
    id: 'sicilian', side: 'white', name: 'Against the Sicilian', began: 'the Sicilian Defence', when: 'You play 1.e4 and Black answers 1...c5', sections: ['sicilian'], guide: 'sicilian',
    plan: {
      moves: 'e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3 e6', shapes: [['f1', 'e2', 'green'], ['e1', 'g1', 'green'], ['c3', 'd4', 'blue']],
      text: 'Bring the bishop out and castle. If Black takes on d4, take back with the c-pawn: you keep a pawn in the centre and your knight gets c3, where it hits the queen.',
    },
  },
  {
    id: 'french', side: 'white', name: 'Against the French', began: 'the French Defence', when: 'You play 1.e4 and Black answers 1...e6', sections: ['french'], guide: 'french',
    plan: {
      moves: 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3', shapes: [['d4', null, 'yellow'], ['c3', 'd4', 'green'], ['b2', 'b4', 'blue']],
      text: 'Your e5 pawn keeps Black’s knight off f6 and gives you more room. Black’s whole plan is to attack d4, so keep it protected. Now b4 can gain more space.',
    },
  },
  {
    id: 'carokann', side: 'white', name: 'Against the Caro-Kann', began: 'the Caro-Kann', when: 'You play 1.e4 and Black answers 1...c6', sections: ['carokann'], guide: 'carowhite',
    plan: {
      moves: 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 Nd7 O-O Ne7 Nh4', shapes: [['h4', 'f5', 'green'], ['f2', 'f4', 'blue']],
      text: 'You have more room and your king is safe. The knight goes after Black’s good bishop, and f4 will support the e5 pawn.',
    },
  },
  {
    id: 'scandinavian', side: 'white', name: 'Against the Scandinavian', began: 'the Scandinavian Defence', when: 'You play 1.e4 and Black answers 1...d5', sections: ['scandinavian'], guide: 'scandinavian',
    plan: {
      moves: 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2', shapes: [['d2', 'a5', 'green'], ['c3', 'd5', 'blue']],
      text: 'The bishop on d2 stares at the queen through your own knight. When the knight moves, the queen is attacked, so look for a strong square such as d5 or e4.',
    },
  },
  {
    id: 'ruy', side: 'black', name: 'Against the Ruy Lopez', began: 'the Ruy Lopez', when: 'White plays 1.e4 and 3.Bb5', sections: ['ruy'], guide: 'ruy',
    plan: {
      moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O', shapes: [['c6', 'a5', 'green'], ['c7', 'c5', 'blue']],
      text: 'Everything is developed and e5 is protected. Chase the bishop with ...Na5, then play ...c5 to gain space.',
    },
  },
  {
    id: 'scotch', side: 'black', name: 'Against the Scotch and Four Knights', began: 'the Scotch or the Four Knights', when: 'White plays 1.e4 and 3.d4 or 3.Nc3', sections: ['scotch', 'knights'], guide: 'scotch',
    plan: {
      moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5', shapes: [['c5', 'd4', 'green'], ['c6', 'd4', 'green'], ['d8', 'f6', 'blue']],
      text: 'Two of your pieces attack the d4 knight. Add the queen with ...Qf6, which also looks at f2, then develop and castle.',
    },
  },
  {
    id: 'blackopen', side: 'black', name: 'Other tries after 1.e4 e5', began: '1.e4 e5 and a less common plan for White', when: 'White plays a quiet move such as 2.d3, or 2.Nc3, 2.f4, 2.Bc4, 2.d4', sections: ['quiet', 'vienna', 'kingsgambit', 'bishops', 'centergame', 'ponziani'],
    plan: {
      moves: 'e4 e5 Nc3 Nf6 f4 d5', shapes: [['d5', 'e4', 'green']],
      text: 'When White leaves the main road, develop and look for ...d5. Hitting the centre is the best answer to an early f-pawn push.',
    },
  },
  {
    id: 'whiteopen', side: 'white', name: 'Other answers after 1.e4 e5', began: '1.e4 e5 and then no 2...Nc6', when: 'Black avoids 2...Nc6', sections: ['petrov', 'philidor', 'weaksecond', 'latvian', 'elephant'],
    plan: {
      moves: 'e4 e5 Nf3 d6 d4', shapes: [['d4', 'e5', 'green'], ['f1', 'c4', 'blue']],
      text: 'If Black plays slowly, take the centre with d4 and develop with the bishop to c4. Your pieces get more room than Black’s.',
    },
  },
  {
    id: 'whiteother', side: 'white', name: 'Rarer answers to 1.e4', began: '1.e4 and a rarer answer', when: 'Black plays 1...d6, 1...g6, 1...Nf6 or something odd', sections: ['pirc', 'modern', 'alekhine', 'nimzowitsch'],
    plan: {
      moves: 'e4 d6 d4 Nf6 Nc3 g6 Be3 Bg7 Qd2', shapes: [['e3', 'h6', 'green'], ['h2', 'h4', 'blue']],
      text: 'Queen and bishop line up for Bh6, which trades the bishop that guards Black’s king. Castle queenside and push the h-pawn.',
    },
  },
  {
    id: 'blackother', side: 'black', name: 'Rare first moves', began: 'a rare first move', when: 'White starts with neither 1.e4 nor 1.d4', sections: ['bird', 'larsen', 'rarefirst'],
    plan: {
      moves: 'b3 e5 Bb2 Nc6 e3 d5', shapes: [['e5', null, 'yellow'], ['d5', null, 'yellow']],
      text: 'One rule covers them all: take the centre with your pawns, bring the pieces out and castle.',
    },
  },
];
export const unit = (id) => PATH.find((u) => u.id === id);
// The openings of the whole course.
export const WHOLE_COURSE = PATH.filter((u) => !u.optional).map((u) => u.id);

// The opening a chapter of this colour belongs to. Chapters the path doesn't name, such as
// ones you add, join the last opening of their colour.
export function unitOf(side, sectionId) {
  const chain = sectionId && section(sectionId) ? [sectionId, ...ancestors(sectionId).map((a) => a.id).reverse()] : [];
  for (const id of chain) {
    const u = PATH.find((x) => x.side === side && x.sections.includes(id));
    if (u) return u;
  }
  return PATH.findLast((u) => u.side === side);
}

// Whether a map section belongs to one of these openings, whichever side they are played from.
export function covers(openings, sectionId) {
  if (!sectionId || !section(sectionId)) return false;
  const chain = [sectionId, ...ancestors(sectionId).map((a) => a.id)];
  return openings.some((id) => unit(id)?.sections.some((s) => chain.includes(s)));
}

// Pure. `sectionOf` maps chapter ids to map sections. Returns, for every opening on the path,
// {unit, cards, chapterIds}: a position belongs to each opening that reaches it.
export function buildUnits({ chapters, cards, sectionOf }) {
  const out = new Map(PATH.map((u) => [u.id, { unit: u, cards: [], chapterIds: [] }]));
  const place = new Map();
  for (const c of chapters) {
    if (c.kind !== 'repertoire') continue;
    const u = unitOf(c.orientation === 'black' ? 'black' : 'white', sectionOf.get(c.id));
    out.get(u.id).chapterIds.push(c.id);
    place.set(c.id, u.id);
  }
  for (const card of cards) {
    const ids = new Set((card.chapterIds || [card.chapterId]).map((id) => place.get(id)).filter(Boolean));
    for (const id of ids) out.get(id).cards.push(card);
  }
  return out;
}

// Which openings are started: {[id]: {stage, paused, at}}. `stage` is no longer used; older copies
// of the app that sync with this one still read it. Without a saved path, it is the openings
// already begun in the drills, or else the first one (`first`). A position that several openings share
// counts for the first of them only.
export function defaultPath(units, first = PATH[0].id) {
  const state = {};
  const counted = new Set();
  for (const [id, e] of units) {
    if (e.cards.some((c) => c.seen && !counted.has(c.key))) state[id] = { stage: 1, paused: false };
    for (const c of e.cards) counted.add(c.key);
  }
  return Object.keys(state).length ? state : { [first]: { stage: 1, paused: false } };
}

// The positions due for review, most overdue first. A paused opening's reviews wait, unless a
// started opening needs the same position. `side` picks the openings you play as one colour.
export function pathReviews(units, state, { now = Date.now(), side = null } = {}) {
  const active = new Set();
  const paused = new Set();
  const all = new Map();
  for (const [id, e] of units) {
    if (side && e.unit.side !== side) continue;
    for (const c of e.cards) {
      all.set(c.key, c);
      if (state[id]?.paused) paused.add(c.key);
      else if (state[id]) active.add(c.key);
    }
  }
  return [...all.values()].filter((c) => c.seen && c.due <= now && (active.has(c.key) || !paused.has(c.key))).sort((a, b) => a.due - b.due);
}

// ---- With the database ------------------------------------------------------------------

// {units, imports, state}: the openings, the chapters someone brought along, and which openings are started.
export async function loadPath() {
  const chapters = await allChapters();
  const { chapterSectionOf: sectionOf } = await loadSectionIndex();
  const units = buildUnits({ chapters, cards: await allSrs(), sectionOf });
  let state = await getSetting('openingPath', null);
  const training = await getSetting('training', null); // src/training.js
  const chosen = training?.plan === 'chosen' ? training.openings : null;
  const imports = chapters.filter(isImported);
  const first = chosen?.[0] || [...units.values()].find((e) => imports.some((c) => e.chapterIds.includes(c.id)))?.unit.id;
  if (!state && chosen && !first) return { units, imports, state: {} }; // nothing chosen yet
  if (!state) { state = defaultPath(units, chosen ? first : undefined); await setSetting('openingPath', state, { stamp: false }); }
  return { units, imports, state };
}

// Start, pause or resume an opening, or note that you worked on it (`at`).
export async function updatePath(id, change) {
  const { state } = await loadPath();
  const next = { ...state, [id]: { stage: 1, paused: false, ...state[id], ...change, at: Date.now() } };
  await setSetting('openingPath', next);
  return next;
}
