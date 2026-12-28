// The chapters of the opening book: every section of the Opening Map, plus openings that are
// worth a table of their own but have no place on the map. (Adding them to the map would move
// chapters and games that are already filed there.)
import { SECTIONS } from './openingMap.js';

const EXTRA = [
  // ---- 1.e4 e5 ------------------------------------------------------------------------
  { id: 'ruy-berlin', parent: 'ruy', group: 'open', name: 'Berlin Defence (3...Nf6)', moves: '1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6', eco: 'C65–C67',
    idea: 'Black hits e4 at once. After 4.O-O Nxe4 the queens often come off early and Black is very hard to beat; 4.d3 keeps more pieces on.' },
  { id: 'ruy-exchange', parent: 'ruy', group: 'open', name: 'Exchange (4.Bxc6)', moves: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6', eco: 'C68–C69',
    idea: 'White gives up the bishop to double Black\'s pawns. White wants pieces traded, because the pawn ending is good; Black has the two bishops.' },
  { id: 'ruy-open', parent: 'ruy', group: 'open', name: 'Open Variation (5...Nxe4)', moves: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Nxe4', eco: 'C80–C83',
    idea: 'Black takes on e4 and gives the pawn back with ...b5 and ...d5. Black gets active pieces, White gets targets on d5 and c5.' },
  { id: 'ruy-closed', parent: 'ruy', group: 'open', name: 'Closed Variation (5...Be7)', moves: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6', eco: 'C84–C99',
    idea: 'White builds slowly with c3, h3 and d4. Black holds e5 and picks a plan: ...Na5 and ...c5, ...Bb7, or ...Nb8-d7.' },
  { id: 'ruy-marshall', parent: 'ruy', group: 'open', name: 'Marshall Attack (8...d5)', moves: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 O-O 8. c3 d5', eco: 'C89',
    idea: 'Black gives the e5 pawn to attack the white king with ...Bd6, ...Qh4 and ...Bg4. White defends and hopes the extra pawn counts later.' },
  // ---- 1.e4, other replies --------------------------------------------------------------
  { id: 'smithmorra', parent: 'sicilian', group: 'semi', name: 'Smith-Morra Gambit (3.c3)', moves: '1. e4 c5 2. d4 cxd4 3. c3', eco: 'B21',
    idea: 'A pawn for quick development and open c- and d-files. Black can take and defend carefully, or decline with 3...Nf6 or 3...d5.' },
  { id: 'rossolimo', parent: 'sicilian', group: 'semi', name: 'Rossolimo (2...Nc6 3.Bb5)', moves: '1. e4 c5 2. Nf3 Nc6 3. Bb5', eco: 'B30–B31',
    idea: 'White develops, castles and may double Black\'s pawns with Bxc6, avoiding the sharp main lines.' },
  { id: 'moscow', parent: 'sicilian', group: 'semi', name: 'Moscow (2...d6 3.Bb5+)', moves: '1. e4 c5 2. Nf3 d6 3. Bb5+', eco: 'B51–B52',
    idea: 'A check that trades a bishop or gains time to castle. White then builds with c3 and d4, or c4.' },
  { id: 'accelerateddragon', parent: 'sicilian', group: 'semi', name: 'Accelerated Dragon (4...g6)', moves: '1. e4 c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4 g6', eco: 'B34–B39',
    idea: 'Black fianchettoes without ...d6, hoping to play ...d5 in one move. White\'s space-grabbing answer is 5.c4, the Maroczy Bind.' },
  { id: 'scheveningen', parent: 'sicilian', group: 'semi', name: 'Scheveningen (5...e6)', moves: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 e6', eco: 'B80–B89',
    idea: 'Small pawns on d6 and e6 guard the centre. White attacks with g4 (Keres) or f4 and castles; Black counters on the c-file.' },
  { id: 'classicalsicilian', parent: 'sicilian', group: 'semi', name: 'Classical (5...Nc6)', moves: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 Nc6', eco: 'B56–B69',
    idea: 'Both black knights come out first. White\'s main try is 6.Bg5 (Richter-Rauzer) with Qd2 and long castling.' },
  { id: 'frenchexchange', parent: 'french', group: 'semi', name: 'Exchange (3.exd5)', moves: '1. e4 e6 2. d4 d5 3. exd5', eco: 'C01',
    idea: 'The symmetrical line. It frees Black\'s c8 bishop, so Black is comfortable; both sides develop and fight for the e-file.' },
  { id: 'owen', group: 'semi', name: "Owen's Defence (1...b6)", moves: '1. e4 b6', eco: 'B00',
    idea: 'Black puts the bishop on b7 to hit e4. Take the centre with d4, guard e4 with Bd3 and Nc3 or Qe2, and develop.' },
  // ---- 1.d4 d5 --------------------------------------------------------------------------
  { id: 'qgdexchange', parent: 'qgd', group: 'closed', name: 'Exchange (4.cxd5)', moves: '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. cxd5 exd5', eco: 'D35–D36',
    idea: 'White gets a fixed centre and a clear plan: push b4-b5 against Black\'s c6 pawn, or castle long and attack. Black plays on the kingside and the e-file.' },
  { id: 'tarraschdefence', parent: 'qg', group: 'closed', name: 'Tarrasch Defence (3...c5)', moves: '1. d4 d5 2. c4 e6 3. Nc3 c5', eco: 'D32–D34',
    idea: 'Black accepts a lone d-pawn for free piece play. White blocks and attacks that pawn, usually with g3 and Bg2.' },
  { id: 'chigorin', parent: 'qg', group: 'closed', name: 'Chigorin Defence (2...Nc6)', moves: '1. d4 d5 2. c4 Nc6', eco: 'D07',
    idea: 'Black develops fast and pressures d4 with pieces instead of pawns, often giving a bishop for a knight.' },
  { id: 'albin', parent: 'qg', group: 'closed', name: 'Albin Countergambit (2...e5)', moves: '1. d4 d5 2. c4 e5', eco: 'D08–D09',
    idea: 'Black gives a pawn for a wedge on d4. White should not hurry with e3 (there is a famous trap); Nf3 and g3 or a3 is safe.' },
  { id: 'bdg', group: 'closed', name: 'Blackmar-Diemer Gambit (2.e4)', moves: '1. d4 d5 2. e4', eco: 'D00',
    idea: 'White gives a pawn for open lines and a quick attack on f7 and h7. Black takes, develops and castles with care.' },
  // ---- 1.d4 Nf6 -------------------------------------------------------------------------
  { id: 'modernbenoni', parent: 'benoni', group: 'indian', name: 'Modern Benoni (3...e6)', moves: '1. d4 Nf6 2. c4 c5 3. d5 e6', eco: 'A60–A79',
    idea: 'Black trades on d5 to get a queenside pawn majority and an open diagonal for the g7 bishop. White has the centre and aims for e4-e5.' },
  { id: 'benko', parent: 'benoni', group: 'indian', name: 'Benko Gambit (3...b5)', moves: '1. d4 Nf6 2. c4 c5 3. d5 b5', eco: 'A57–A59',
    idea: 'Black gives a pawn for lasting pressure on the open a- and b-files. White is a pawn up but has to defend for a long time.' },
  { id: 'bogo', group: 'indian', name: 'Bogo-Indian Defence (3...Bb4+)', moves: '1. d4 Nf6 2. c4 e6 3. Nf3 Bb4+', eco: 'E11',
    idea: 'A simple check that helps Black castle quickly and trade a pair of pieces. White gets a little more space.' },
  { id: 'budapest', group: 'indian', name: 'Budapest Gambit (2...e5)', moves: '1. d4 Nf6 2. c4 e5', eco: 'A51–A52',
    idea: 'Black attacks the centre at once and usually wins the pawn back on e5 with ...Ng4, ...Nc6 and ...Bb4+. Watch for quick mates on d3.' },
  { id: 'oldindian', group: 'indian', name: 'Old Indian Defence (2...d6)', moves: '1. d4 Nf6 2. c4 d6', eco: 'A53–A55',
    idea: 'Black prepares ...e5 and develops the bishop to e7 rather than g7: solid, a little passive.' },
  // ---- Flank and other ------------------------------------------------------------------
  { id: 'englishsym', parent: 'english', group: 'flank', name: 'Symmetrical (1...c5)', moves: '1. c4 c5', eco: 'A30–A39',
    idea: 'Black copies White. The game turns on who gets in the d-pawn push first, d4 or ...d5.' },
  { id: 'englishe5', parent: 'english', group: 'flank', name: 'Reversed Sicilian (1...e5)', moves: '1. c4 e5', eco: 'A20–A29',
    idea: 'A Sicilian with colours swapped and an extra move for White. White presses on d5 with Nc3, g3 and Bg2.' },
  { id: 'polish', group: 'flank', name: 'Polish Opening (1.b4)', moves: '1. b4', eco: 'A00',
    idea: 'White gains space on the queenside and plays Bb2 against e5. Black takes the centre with ...e5 or ...d5.' },
  { id: 'grob', group: 'flank', name: 'Grob Opening (1.g4)', moves: '1. g4', eco: 'A00',
    idea: 'White weakens the kingside for a trick on the long diagonal. Black answers ...d5 and ...c6 and stands well.' },
  { id: 'd4other', group: 'flank', name: 'Other 1.d4 lines (1...d6, 1...g6, 1...e6)', moves: '1. d4', eco: 'A40–A44',
    idea: 'Black waits before choosing a setup, and often steers back into a well-known opening. White takes the centre with c4 and e4.' },
];

// Map order, each extra chapter after its parent's own sub-chapters (or at the end of its group).
// Trap lines with a section of their own on the Map stay in their parent's table in the book.
const IN_PARENT = new Set(['dubov', 'friedliver']);
function merged() {
  const out = SECTIONS.filter((s) => !IN_PARENT.has(s.id));
  for (const e of EXTRA) {
    let at = -1;
    out.forEach((s, i) => { if (e.parent ? s.id === e.parent || s.parent === e.parent : s.group === e.group) at = i; });
    out.splice(at + 1, 0, e);
  }
  return out;
}
export const CHAPTERS = merged();

// Where named lines go when they reach none of the chapters' own positions (first match wins).
export const FILE_UNDER = [
  ['1. e4 d6', 'pirc'], ['1. e4 e5 2. Nf3 Nc6', 'knights'], ['1. e4 e5 2. Nf3', 'weaksecond'], ['1. e4 e5', 'quiet'], ['1. e4', 'nimzowitsch'],
  ['1. d4 d5', 'londond5'], ['1. d4 Nf6 2. c4 g6', 'kid'], ['1. d4 Nf6 2. c4 e6', 'nimzo'], ['1. d4 Nf6 2. c4', 'd4other'], ['1. d4 Nf6', 'd4-systems'],
  ['1. d4', 'd4other'], ['', 'rarefirst'],
];

const byId = new Map(CHAPTERS.map((c) => [c.id, c]));
export const chapter = (id) => byId.get(id) || null;
export const subChapters = (id) => CHAPTERS.filter((c) => c.parent === id);
export const sansOf = (moves) => moves.replace(/\d+\.(\.\.)?/g, ' ').trim().split(/\s+/).filter(Boolean);
