// One-off: builds the version 2 bundle (organized by the Opening Map) from the version 1
// files. Chapters that mixed several openings are split by opening, keeping every move and
// note; codes like "W1"/"B6b"/"P3" are replaced by descriptive names; model games move to
// the Ideas set; new chapters are appended from <new-content-dir>.
//
//   node scripts/reorganize-v2.mjs <v1-dir> <new-content-dir> <out-dir>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parsePgnFile, toPgn, makeNode } from '../src/pgn.js';

const [v1, extra, out] = process.argv.slice(2);
const load = (f) => new Map(parsePgnFile(readFileSync(join(v1, f), 'utf8')).map((g) => [g.headers.Event, g]));
const W = load('repertoire_white.pgn');
const B = load('repertoire_black.pgn');
const P = load('plans.pgn');
const raw = (dir, f) => readFileSync(join(dir, f), 'utf8').trim();

function clone(src, parent) {
  const n = makeNode(parent, src.san, src.uci, src.fen, {
    comment: src.comment, nags: [...src.nags], shapes: [...(src.shapes || [])], preComment: src.preComment, tags: src.tags,
  });
  n.children = src.children.map((c) => clone(c, n));
  return n;
}

// The chapter's tree, keeping only the branches in `keep` at the end of `path`.
function extract(game, path = [], keep = null) {
  const root = clone(game.root, null);
  let n = root;
  for (const san of path) n = n.children.find((c) => c.san === san);
  if (!n) throw new Error(`path ${path.join(' ')} not in ${game.headers.Event}`);
  if (keep) {
    n.children = keep.map((san) => {
      const c = n.children.find((x) => x.san === san);
      if (!c) throw new Error(`${san} not after ${path.join(' ')} in ${game.headers.Event}`);
      return c;
    });
  }
  // "White repertoire: X" intros only repeated the old chapter name.
  if (/^(White|Black) repertoire:/.test(root.comment)) root.comment = '';
  return root;
}

function chapter(name, orientation, root, section = null) {
  const headers = { Event: name, Result: '*', Orientation: orientation };
  if (section) headers.Section = section;
  return toPgn(headers, root).trim();
}

function asIs(game, name, extraHeaders = {}) {
  const { Event, ...rest } = game.headers;
  return toPgn({ Event: name, ...rest, ...extraHeaders }, extract(game)).trim();
}

const e4e5 = ['e4', 'e5'];
const italian = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'];
const white = [
  chapter('Evans Gambit', 'white', extract(W.get('W1 Evans Gambit'))),
  chapter('Two Knights: 4.d3', 'white', extract(W.get('W2 Two Knights and other 3rd moves'), italian, ['Nf6'])),
  chapter("Italian: Black's rare 3rd moves", 'white', extract(W.get('W2 Two Knights and other 3rd moves'), italian, ['Be7', 'd6', 'Nd4', 'f5'])),
  chapter('Petrov: 3.Nxe5', 'white', extract(W.get("W3 Black's other 2nd moves"), [...e4e5, 'Nf3'], ['Nf6'])),
  chapter('Philidor: 3.d4', 'white', extract(W.get("W3 Black's other 2nd moves"), [...e4e5, 'Nf3'], ['d6'])),
  chapter('Latvian Gambit', 'white', extract(W.get("W3 Black's other 2nd moves"), [...e4e5, 'Nf3'], ['f5'])),
  chapter('Elephant Gambit', 'white', extract(W.get("W3 Black's other 2nd moves"), [...e4e5, 'Nf3'], ['d5'])),
  chapter('Sicilian: Alapin 2.c3', 'white', extract(W.get('W4 Sicilian: Alapin 2.c3'))),
  chapter('French: Advance 3.e5', 'white', extract(W.get('W6 French: Advance 3.e5'))),
  chapter('Caro-Kann: Advance 3.e5', 'white', extract(W.get('W5 Caro-Kann: Advance 3.e5'))),
  chapter('Scandinavian: 2.exd5', 'white', extract(W.get('W7 Scandinavian: 2.exd5'))),
  raw(extra, 'white-new.pgn'),
];

const b3 = B.get('B3 Scotch, Four Knights, Ponziani');
const b4 = B.get("B4 White's other 2nd moves");
const b8 = B.get('B8 Trompowsky (2.Bg5) and Torre');
const black = [
  chapter('vs Italian: 3...Bc5 (and the Evans)', 'black', extract(B.get('B1 Italian with 3...Bc5'))),
  chapter('vs Ruy Lopez: Closed', 'black', extract(B.get('B2 Ruy Lopez'))),
  chapter('vs Scotch', 'black', extract(b3, ['e4', 'e5', 'Nf3', 'Nc6'], ['d4'])),
  chapter('vs Three and Four Knights', 'black', extract(b3, ['e4', 'e5', 'Nf3', 'Nc6'], ['Nc3'])),
  chapter('vs Ponziani and 3.Be2', 'black', extract(b3, ['e4', 'e5', 'Nf3', 'Nc6'], ['c3', 'Be2']), 'ponziani'),
  chapter('vs Vienna', 'black', extract(b4, e4e5, ['Nc3'])),
  chapter("vs King's Gambit", 'black', extract(b4, e4e5, ['f4'])),
  chapter("vs Bishop's Opening", 'black', extract(b4, e4e5, ['Bc4'])),
  chapter('vs Center Game and Danish', 'black', extract(b4, e4e5, ['d4'])),
  chapter('vs 2.Qh5', 'black', extract(b4, e4e5, ['Qh5'])),
  raw(extra, 'kid.pgn'),
  chapter('vs London (2.Bf4)', 'black', extract(B.get('B5 London System (2.Bf4)'))),
  chapter('vs Jobava London (Nc3 and Bf4)', 'black', extract(B.get('B6 Jobava London (Nc3 + Bf4)')), 'jobava'),
  chapter('vs Barry Attack', 'black', extract(B.get('B7 Barry Attack')), 'jobava'),
  chapter('vs Trompowsky (2.Bg5)', 'black', extract(b8, ['d4', 'Nf6'], ['Bg5'])),
  chapter('vs Torre (2.Nf3 and Bg5)', 'black', extract(b8, ['d4', 'Nf6'], ['Nf3'])),
  chapter('vs Colle and Zukertort', 'black', extract(B.get('B9 Colle and Zukertort'))),
];

const plan = (code, name) => asIs(P.get(code), name);
const plans = [
  plan('P1 Evans plan: Ba3 and the uncastled king', 'Evans plan: Ba3 and the uncastled king'),
  plan('P2 Evans plan: the Qb3 line, winning e5 back', 'Evans plan: the Qb3 line, winning e5 back'),
  plan('P3 Evans plan: the Normal Position, rook lift and e5 break', 'Evans plan: the Normal Position, rook lift and e5 break'),
  asIs(W.get('W1b Model game: The Evergreen Game'), 'Model game: The Evergreen Game (Evans Gambit)'),
  plan('P4 Italian plan (White): bishop retreat, a4, Nbd2-f1-g3', 'Italian plan (White): bishop retreat, a4, Nbd2-f1-g3'),
  plan('P4b Italian plan (Black): ...Ba7, ...h6, ...Re8, trade the bishops', 'Italian plan (Black): ...Ba7, ...h6, ...Re8, trade the bishops'),
  raw(extra, 'plans-new.pgn'),
  plan('P5 KID plan vs London: ...c5, ...Qb6, the c-file', 'KID plan vs London: ...c5, ...Qb6, the c-file'),
  plan('P6 KID plan vs London: the bishop pair after ...Nh5', 'KID plan vs London: the bishop pair after ...Nh5'),
  plan('P7 KID plan: the closed center, ...Nd7 and ...f5', 'KID plan vs the Colle: the closed centre, ...Nd7 and ...f5'),
  plan('P8 KID plan vs Torre: ...a5-a4 space, ...g5, ...Nh5-f4', 'KID plan vs Torre: ...a5-a4 space, ...g5, ...Nh5-f4'),
  asIs(B.get('B6b Your game: Jobava London (annotated)'), 'My game: Jobava London (annotated)'),
];

// Every old move must still be somewhere in the new bundle.
const count = (pgns) => pgns.map((p) => parsePgnFile(p)).flat().reduce((a, g) => { let k = 0; const st = [g.root]; while (st.length) { const n = st.pop(); k++; st.push(...n.children); } return a + k; }, 0);

writeFileSync(join(out, 'repertoire_white.pgn'), white.join('\n\n') + '\n');
writeFileSync(join(out, 'repertoire_black.pgn'), black.join('\n\n') + '\n');
writeFileSync(join(out, 'plans.pgn'), plans.join('\n\n') + '\n');
writeFileSync(join(out, 'fundamentals.pgn'), raw(extra, 'fundamentals.pgn') + '\n');
console.log(`white ${white.length} chapters / ${count(white)} nodes; black ${black.length} / ${count(black)}; plans ${plans.length} / ${count(plans)}`);
