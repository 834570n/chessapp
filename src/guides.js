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
    id: 'italian', section: 'italian', side: 'white', name: 'Italian Game',
    intro: 'White develops fast and points the bishop at f7. Against 3...Bc5 you play the Evans Gambit; against everything else you build slowly and improve every piece. New to it? Learn the lines under “Start here” first; the rest can wait.',
    ideas: [
      'Knight to f3, bishop to c4, castle: three useful moves before any plan.',
      'c3 gives the bishop a home on c2 and prepares d4.',
      'The b1 knight travels d2, f1, g3 and looks at f5 and h5.',
      'Play d4 when your pieces are ready, not before.',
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
    id: 'kid', section: 'kid', side: 'black', name: 'King’s Indian Defence',
    intro: 'You let White build a big centre, get your king safe, and then hit it. The same six moves work against almost everything after 1.d4. Learn “Start here” first: the set-up, the ...e5 break and the attack with ...f5.',
    ideas: [
      'The set-up: ...Nf6, ...g6, ...Bg7, ...d6 and castle. Then strike with ...e5.',
      'The g7 bishop is your best piece. Don’t trade it for nothing.',
      'When White closes the centre with d5, attack on the king’s side with ...f5, ...f4 and ...g5.',
      'When White plays f4 or pins you with Bg5, use ...c5 instead of ...e5.',
      'Put a knight on c5 when you can, and play ...a5 first so that b4 can’t chase it.',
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
