// Opening guides: walkthroughs of an opening with the ideas explained and drawn on the board.
// The lines live in public/data/guides.pgn, one game per line, with no variations:
//   [Guide "carokann"]  the guide it belongs to (GUIDES below)
//   [Drill "no"]        left out of the drills, because your side goes wrong in it
//   [Line] [Group] [Summary] [Section]  its name, heading, one-sentence summary, map section
//   { [%key Title] [%csl …] [%cal …] text }  a key position, squares, arrows, explanation
// Lines share their first moves. An explanation is written once, in the first line that
// reaches the position, and is shown in every other line that passes through it.
import { parsePgnFile, mainline, fenKey } from './pgn.js';
import { ancestors } from './openingMap.js';

export const GUIDES = [
  {
    id: 'evans', section: 'evans', side: 'white', name: 'Evans Gambit',
    intro: 'White gives a pawn on move 4 to win time: c3 and d4 come with threats, and Black’s king is often caught in the centre.',
    ideas: [
      'Time over material: every pawn move (b4, c3, d4) hits something.',
      'Bc4 and Qb3 aim at f7, the weakest square in Black’s camp.',
      'Ba3 covers f8, so Black cannot castle kingside.',
      'If the attack fades, use the centre: break with e5 or d5.',
    ],
  },
  {
    id: 'friedliver', section: 'friedliver', side: 'white', name: 'Fried Liver Attack',
    intro: 'Against 3...Nf6 you attack f7 at once with 4.Ng5. The natural reply 5...Nxd5 walks into a knight sacrifice that drags the king out. If Black knows better, you play the line grandmasters use today.',
    ideas: [
      'Knight on g5 and bishop on c4 both hit f7. Check first whether Black has seen it.',
      'After 5...Nxd5, take on f7 and give check with Qf3: king and d5 knight are both attacked.',
      'If the king holds the knight from e6, play Nc3, castle and d4. Keep opening lines.',
      'After 5...Na5, take the pawn and play the modern 8.Bd3. You are a pawn up and Black is active.',
    ],
  },
  {
    id: 'dubov', section: 'dubov', side: 'white', name: 'Dubov’s Gambit',
    intro: 'A modern surprise against 3...Bc5, made famous by Daniil Dubov in 2020. You play c3 and d4, and then, instead of taking back, b4. It carries more risk than the Fried Liver: against exact play Black is slightly better.',
    ideas: [
      '6.b4 attacks the bishop. If Black takes on b4, c3 or e4, you win a piece.',
      'After ...Bb6 or ...Be7, push e5 and chase the knight.',
      'Castle early. The rook on e1 pins whatever stands on the e-file.',
      'If Black plays 4...d6 first, there is no gambit: take back on d4 and enjoy the centre.',
    ],
  },
  {
    id: 'italian', section: 'italian', side: 'white', name: 'Italian Game',
    intro: 'White develops fast and points the bishop at f7. Against 3...Nf6 you play the Fried Liver, against 3...Bc5 the Evans Gambit or Dubov’s gambit; each has its own guide. This one covers Black’s other moves, and the quiet 4.d3 for when you want a calm game.',
    ideas: [
      'Knight to f3, bishop to c4, castle: three useful moves before any plan.',
      'c3 gives the bishop a home on c2 and prepares d4.',
      'The b1 knight travels d2, f1, g3 and looks at f5 and h5.',
      'Play d4 when your pieces are ready, not before.',
    ],
  },
  {
    id: 'londonwhite', section: 'londond5', side: 'white', name: 'London System',
    intro: 'You play 1.d4 and 2.Bf4 against almost everything and get the same solid set-up each game. There is little to memorise, so you can spend your time on the plans. Learn “Start here” first.',
    ideas: [
      'The bishop comes out to f4 before e3 shuts it in.',
      'The pyramid c3, d4 and e3 is hard to attack. Bd3 and the two knights complete it.',
      'A knight on e5, supported by f4, starts your attack on the king.',
      'When Black attacks b2 with the queen, answer with Qb3 or protect it calmly.',
    ],
  },
  {
    id: 'italianblack', section: 'giuoco', side: 'black', name: 'Italian Game as Black',
    intro: 'You meet the Italian with 3...Bc5 and develop as actively as White does. Most games are quiet, so knowing where the pieces belong matters more than memorising. Learn “Start here” and the early tricks first; the rest can wait.',
    ideas: [
      'Match White: ...Bc5, ...Nf6, ...d6 and castle.',
      '...a6 and ...Ba7 keep the bishop safe and on its best diagonal.',
      'If White opens the centre early, hit back with ...d5.',
      'Offer to trade the c4 bishop with ...Be6. It is White’s best piece.',
    ],
  },
  {
    id: 'qgd', section: 'qgd', side: 'black', name: 'Queen’s Gambit Declined',
    intro: 'You answer 1.d4 with 1...d5 and keep the centre with ...e6. It is one of the oldest and safest defences, and the same moves also work against the London and the English. Learn “Start here” first.',
    ideas: [
      'The set-up: ...d5, ...e6, ...Nf6, ...Be7 and castle.',
      'When White’s bishop goes to d3, take on c4: it has to move twice.',
      'You have a little less room, so trades help you. Look for ...Ne4.',
      'Free your c8 bishop with ...c5, ...e5 or ...b6.',
    ],
  },
  {
    id: 'kid', section: 'kid', side: 'black', name: 'King’s Indian Defence',
    intro: 'You let White build a big centre, get your king safe, and then hit it. The same six moves work against almost everything after 1.d4. Learn “Start here” first: the set-up, the ...e5 break and a home for your knight on c5. The famous attack with ...f5, ...f4 and ...g5 comes after that.',
    ideas: [
      'The set-up: ...Nf6, ...g6, ...Bg7, ...d6 and castle. Then strike with ...e5.',
      'The g7 bishop is your best piece. Don’t trade it for nothing.',
      'Only when White has closed the centre with d5 may your king’s pawns run: ...f5, ...f4 and ...g5. While the centre is open, keep them at home.',
      'When White plays f3 or f4, or pins you with Bg5, use ...c5 instead of ...e5.',
      'Put a knight on c5 when you can, and play ...a5 first so that b4 can’t chase it.',
    ],
  },
  {
    id: 'london', section: 'london', side: 'black', name: 'Against the London and quiet systems',
    intro: 'White plays 1.d4 without c4 and builds the same set-up every game. You answer with your King’s Indian moves and one simple plan against each system.',
    ideas: [
      'Keep your set-up: ...Nf6, ...g6, ...Bg7, castle and ...d6.',
      'The London bishop leaves b2 without a guard. Remember ...c5 and ...Qb6.',
      'If White’s knight comes to c3 early, play ...d5 to stop e4.',
      'White is slow in these openings, so ...e5 or ...c5 gives you an equal game.',
    ],
  },
  {
    id: 'sicilian', section: 'alapin', side: 'white', name: 'Against the Sicilian: 2.c3',
    intro: 'The Sicilian, 1...c5, is one of the most popular answers to 1.e4. With 2.c3 you prepare a full centre and stay out of Black’s favourite lines.',
    ideas: [
      'c3 supports d4. If Black takes, take back with the c-pawn.',
      'When Black’s queen lands on d5, develop around it and hit it with Nc3 once c3 is free.',
      'When Black plays ...Nf6, chase the knight with e5.',
      'With a lone pawn on d4, keep pieces on the board and play actively.',
    ],
  },
  {
    id: 'french', section: 'frenchadvance', side: 'white', name: 'Against the French: 3.e5',
    intro: 'You close the centre and take space. Black will attack your d4 pawn with everything, so the whole opening is about holding it.',
    ideas: [
      'The e5 pawn takes f6 from Black’s knight and gives you room on the king’s side.',
      'Protect d4 with c3, Nf3 and, if needed, a knight on c2.',
      'Black’s c8 bishop is shut in. Don’t open the position for it.',
      'Once d4 is safe, castle and play where you have more space.',
    ],
  },
  {
    id: 'carowhite', section: 'ckadvance', side: 'white', name: 'Against the Caro-Kann: 3.e5',
    intro: 'The same space-gaining push as against the French. The difference is that Black’s bishop gets out to f5, and it becomes your target.',
    ideas: [
      'Take space with e5, then develop quietly: Nf3, Be2 and castle.',
      'Hunt the f5 bishop with Nh4 when you are ready.',
      'When Black attacks d4 with ...c5, support it with c3.',
      'If Black shuts the bishop in with ...e6 first, you have a French with an extra move.',
    ],
  },
  {
    id: 'scandinavian', section: 'scandinavian', side: 'white', name: 'Against the Scandinavian',
    intro: 'Black’s queen comes out on move two. You take the pawn, develop with gain of time and end up ahead without knowing much theory.',
    ideas: [
      'Nc3 attacks the queen and develops at once.',
      'Then d4, Nf3 and Bc4: simple moves are enough.',
      'With the queen on a5, Bd2 sets up a hidden attack on it.',
      'If Black takes back with the knight, build a centre and chase it with c4.',
    ],
  },
  {
    id: 'ruy', section: 'ruy', side: 'black', name: 'Against the Ruy Lopez',
    intro: 'White’s bishop goes to b5 and attacks the knight that protects e5. Your pawn is safer than it looks, and the first moves are easy to remember.',
    ideas: [
      'Ask the bishop with ...a6, then develop: ...Nf6, ...Be7.',
      'After White’s Re1 the threat to e5 is real, so play ...b5 at once.',
      'If White takes on c6, take back with the d-pawn.',
      'Later, ...Na5 and ...c5 gain space on the queen’s side.',
    ],
  },
  {
    id: 'scotch', section: 'scotch', side: 'black', name: 'Against the Scotch and Four Knights',
    intro: 'White opens the centre with 3.d4, or develops quietly with 3.Nc3. In both cases active pieces solve your problems.',
    ideas: [
      'Take on d4, then attack White’s knight with ...Bc5.',
      '...Qf6 adds pressure on d4 and looks at f2.',
      'In the Four Knights, copy White until you have castled.',
      'When White allows it, take on e4 and fork with ...d5.',
    ],
  },
  {
    id: 'carokann', section: 'carokann', side: 'black', name: 'Caro-Kann Defence',
    intro: 'Black prepares ...d5 with ...c6 and gets a structure with no weaknesses. The c8 bishop usually comes out before ...e6 closes the door.',
    ideas: [
      'Challenge e4 with ...d5, ready to recapture with the c-pawn.',
      'Develop the light-squared bishop to f5 or g4 before playing ...e6.',
      'Hit White’s centre with ...c5 once you are developed.',
      'When White throws pawns at the bishop, give it a square on h7 in time.',
    ],
  },
];

const KEY = /^\[%key\s+(.+)\]$/;
const keyTitle = (node) => (node.tags || []).map((t) => KEY.exec(t)).filter(Boolean).map((m) => m[1])[0] || '';

// Pure: PGN text in, guides out. A step is {fen, san, uci, ply, nags, text, shapes, key}.
export function buildGuides(text) {
  const games = parsePgnFile(text);
  return GUIDES.map((g) => {
    const notes = new Map(); // position -> the first explanation written for it
    const lines = games.filter((x) => x.headers.Guide === g.id).map((x, index) => {
      const steps = mainline(x.root).map((n) => {
        const k = fenKey(n.fen);
        const own = { text: n.comment, shapes: n.shapes, key: keyTitle(n) };
        const written = own.text || own.shapes.length || own.key;
        if (written && !notes.has(k)) notes.set(k, own);
        return { fen: n.fen, san: n.san, uci: n.uci, ply: n.ply, nags: n.nags, ...(written ? own : notes.get(k) || own) };
      });
      const { Line, Group, Summary, Section, Result, Drill } = x.headers;
      return { index, name: Line, group: Group, summary: Summary, section: Section, drill: Drill !== 'no', result: Result && Result !== '*' ? Result : '', steps };
    });
    // Where each line leaves the ones before it, so it can open there.
    const seen = new Set();
    for (const l of lines) {
      const fresh = l.steps.findIndex((s) => !seen.has(fenKey(s.fen)));
      l.start = Math.max(0, fresh - 1);
      for (const s of l.steps) seen.add(fenKey(s.fen));
    }
    return { ...g, lines };
  });
}

// Other moves the guide covers from this position: [{san, uci, line, ply}], one per move,
// each leading to the first line that plays it.
export function alternatives(guide, line, ply) {
  const here = fenKey(line.steps[ply].fen);
  const out = new Map();
  for (const l of guide.lines) {
    const at = l.steps.findIndex((s) => fenKey(s.fen) === here);
    const next = at < 0 ? null : l.steps[at + 1];
    if (!next || out.has(next.uci) || next.uci === line.steps[ply + 1]?.uci) continue;
    out.set(next.uci, { san: next.san, uci: next.uci, line: l, ply: at + 1 });
  }
  return [...out.values()];
}

// Each key position once, in the order the lines reach them.
export function keyPositions(guide) {
  const out = new Map();
  for (const line of guide.lines) {
    line.steps.forEach((step, ply) => { if (step.key && !out.has(fenKey(step.fen))) out.set(fenKey(step.fen), { line, ply, step }); });
  }
  return [...out.values()];
}

// Guide lines filed under a map section or anything below it: [{guide, line}].
export function linesInSection(guides, sectionId) {
  return guides.flatMap((guide) => guide.lines
    .filter((l) => l.section === sectionId || ancestors(l.section).some((a) => a.id === sectionId))
    .map((line) => ({ guide, line })));
}

// "7.O-O" or "7...Nge7", with move marks left to the caller.
export function stepLabel(step) {
  return `${Math.ceil(step.ply / 2)}${step.ply % 2 ? '.' : '...'}${step.san}`;
}

let loaded = null;
export function loadGuides() {
  loaded ||= fetch('data/guides.pgn', { cache: 'no-cache' })
    .then((r) => { if (!r.ok) throw new Error(`Could not load the opening guides (${r.status})`); return r.text(); })
    .then(buildGuides)
    .catch((e) => { loaded = null; throw e; });
  return loaded;
}
