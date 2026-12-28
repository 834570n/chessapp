// The Opening Map: the one way into everything. Openings are grouped the way players think of
// them (by the first moves), not by the 500 ECO codes. Each section is defined by a position;
// chapters, plans and games are placed on the map automatically by the positions they reach.
import { Chess } from 'chess.js';
import { fenKey, mainline } from './pgn.js';

export const GROUPS = [
  { id: 'open', short: '1.e4 e5', name: '1.e4 e5 · Open Games', eco: 'C20–C99' },
  { id: 'semi', short: '1.e4 other', name: '1.e4 · Semi-Open Games', eco: 'B00–B99, C00–C19' },
  { id: 'closed', short: '1.d4 d5', name: '1.d4 d5 · Closed Games', eco: 'D00–D69' },
  { id: 'indian', short: '1.d4 Nf6', name: '1.d4 Nf6 · Indian Defences', eco: 'A45–A79, D70–D99, E00–E99' },
  { id: 'flank', short: 'Flank', name: 'Flank and other openings', eco: 'A00–A44, A80–A99' },
];

// core: part of the "fundamentals of all common openings" curriculum.
// focus: one of your main openings (pinned at the top of the map).
export const SECTIONS = [
  // ---- 1.e4 e5 ------------------------------------------------------------------------
  { id: 'italian', group: 'open', name: 'Italian Game', moves: '1. e4 e5 2. Nf3 Nc6 3. Bc4', eco: 'C50–C59', core: true,
    idea: 'The bishop aims at f7, Black\'s weakest point. White builds with c3 and d4 for a big centre, or plays the slow d3 setup and manoeuvres (Nbd2–f1–g3).' },
  { id: 'giuoco', parent: 'italian', group: 'open', name: 'Giuoco Piano (3...Bc5)', moves: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5', eco: 'C50, C53–C54', core: true,
    idea: 'Both bishops eye the weak f-pawns. 4.c3 prepares d4; the quiet 4.d3 (Giuoco Pianissimo) keeps tension and is the main grandmaster choice today.' },
  { id: 'evans', parent: 'giuoco', group: 'open', name: 'Evans Gambit', moves: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4', eco: 'C51–C52', core: true, focus: 'white',
    idea: 'A pawn for time: c3 and d4 come with tempo on the bishop. White plays fast (Qb3, Ba3, O-O, Rd1) and keeps Black\'s king in the centre; if the initiative fades, the pawn tells.' },
  { id: 'dubov', parent: 'giuoco', group: 'open', name: 'Dubov’s Gambit (6.b4)', moves: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. b4', eco: 'C53–C54', focus: 'white',
    idea: 'Instead of taking back on d4, White attacks the bishop. Taking on b4, c3 or e4 loses a piece; after 6...Bb6 7.e5 d5 Black holds and the game is sharp.' },
  { id: 'twoknights', parent: 'italian', group: 'open', name: 'Two Knights Defence (3...Nf6)', moves: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6', eco: 'C55–C59', core: true,
    idea: 'Black counterattacks e4. 4.Ng5 attacks f7 (sharp: 4...d5 5.exd5 Na5, or the Traxler 4...Bc5); 4.d3 leads to slow Italian structures.' },
  { id: 'friedliver', parent: 'twoknights', group: 'open', name: 'Fried Liver Attack (4.Ng5)', moves: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5', eco: 'C57–C59', core: true, focus: 'white',
    idea: 'Knight and bishop hit f7. After 4...d5 5.exd5 the natural 5...Nxd5 allows 6.Nxf7, the Fried Liver; the right move is 5...Na5, giving a pawn for quick development.' },
  { id: 'ruy', group: 'open', name: 'Ruy Lopez (Spanish)', moves: '1. e4 e5 2. Nf3 Nc6 3. Bb5', eco: 'C60–C99', core: true,
    idea: 'Pressure on the knight that guards e5. White plays for a lasting edge with c3 and d4; Black usually answers 3...a6 and ...b5, then fights for the centre (Closed, Open, Marshall, Berlin).' },
  { id: 'scotch', group: 'open', name: 'Scotch Game', moves: '1. e4 e5 2. Nf3 Nc6 3. d4', eco: 'C44–C45', core: true,
    idea: 'White opens the centre at once. After 3...exd4 4.Nxd4 Black hits back with 4...Bc5 or 4...Nf6; the game turns on piece activity rather than slow manoeuvres.' },
  { id: 'knights', group: 'open', name: 'Three and Four Knights', moves: '1. e4 e5 2. Nf3 Nc6 3. Nc3', eco: 'C46–C49', core: true,
    idea: 'Natural development. With 3...Nf6 the Four Knights: 4.Bb5 (Spanish) or 4.d4 (Scotch). Solid, symmetrical and good for learning piece play.' },
  { id: 'ponziani', group: 'open', name: 'Ponziani Opening', moves: '1. e4 e5 2. Nf3 Nc6 3. c3', eco: 'C44',
    idea: 'White prepares d4 with c3 before developing. Black should strike at once with 3...Nf6 or 3...d5.' },
  { id: 'petrov', group: 'open', name: 'Petrov Defence', moves: '1. e4 e5 2. Nf3 Nf6', eco: 'C42–C43', core: true,
    idea: 'Black copies White and counterattacks e4. Solid and drawish at the top; remember 3.Nxe5 d6! first (3...Nxe4? 4.Qe2 wins material).' },
  { id: 'philidor', group: 'open', name: 'Philidor Defence', moves: '1. e4 e5 2. Nf3 d6', eco: 'C41', core: true,
    idea: 'A solid but passive defence of e5. White gets space with d4; Black aims for a compact Hanham setup (...Nf6, ...Nbd7, ...Be7, ...c6).' },
  { id: 'latvian', group: 'open', name: 'Latvian Gambit', moves: '1. e4 e5 2. Nf3 f5', eco: 'C40',
    idea: 'A risky counter-gambit that weakens Black\'s king. 3.Nxe5 is the critical answer.' },
  { id: 'elephant', group: 'open', name: 'Elephant Gambit', moves: '1. e4 e5 2. Nf3 d5', eco: 'C40',
    idea: 'Black opens the centre early. 3.exd5 and quick development keep White well on top.' },
  { id: 'weaksecond', group: 'open', name: 'Weak second moves (2...f6, 2...Qf6)', moves: '1. e4 e5 2. Nf3 f6', also: ['1. e4 e5 2. Nf3 Qf6', '1. e4 e5 2. Nf3 Bc5'], eco: 'C40',
    idea: 'Black defends or ignores e5 with a move that breaks a rule: the king is weakened or the queen comes out too early. Develop, take what is offered and open lines.' },
  { id: 'kingsgambit', group: 'open', name: "King's Gambit", moves: '1. e4 e5 2. f4', eco: 'C30–C39', core: true,
    idea: 'The romantic gambit: White gives the f-pawn to open the f-file and build a centre. Black can grab (2...exf4) or decline (2...Bc5, 2...d5).' },
  { id: 'vienna', group: 'open', name: 'Vienna Game', moves: '1. e4 e5 2. Nc3', eco: 'C25–C29', core: true,
    idea: 'White develops the queenside knight first, keeping f4 in reserve (Vienna Gambit). Black usually plays 2...Nf6 and meets f4 with ...d5.' },
  { id: 'bishops', group: 'open', name: "Bishop's Opening", moves: '1. e4 e5 2. Bc4', eco: 'C23–C24',
    idea: 'An early bishop that can transpose to Italian or Vienna lines while avoiding the Petrov.' },
  { id: 'centergame', group: 'open', name: 'Center Game and Danish', moves: '1. e4 e5 2. d4', eco: 'C20–C22',
    idea: 'White opens the centre at once. After 2...exd4, 3.Qxd4 (Center Game) or 3.c3 (Danish Gambit, two pawns for development).' },
  { id: 'quiet', group: 'open', name: 'Quiet second moves (2.d3, 2.h3, 2.c3)', moves: '1. e4 e5 2. d3', also: ['1. e4 e5 2. h3', '1. e4 e5 2. a3', '1. e4 e5 2. c3'], eco: 'C20',
    idea: 'White makes a small move and leaves the centre to you. Develop with ...Nf6 and ...Nc6, then play ...d5.' },
  { id: 'qh5', group: 'open', name: 'Early queen sorties (2.Qh5)', moves: '1. e4 e5 2. Qh5', eco: 'C20',
    idea: 'Threatens Qxe5+ and the f7 mate idea. Defend with 2...Nc6 and ...g6, then gain time on the queen.' },

  // ---- 1.e4, other replies ------------------------------------------------------------------
  { id: 'sicilian', group: 'semi', name: 'Sicilian Defence', moves: '1. e4 c5', eco: 'B20–B99', core: true,
    idea: 'The most popular reply to 1.e4. Black trades a wing pawn for White\'s centre pawn after d4, getting an imbalanced game with the half-open c-file.' },
  { id: 'alapin', parent: 'sicilian', group: 'semi', name: 'Alapin (2.c3)', moves: '1. e4 c5 2. c3', eco: 'B22', core: true,
    idea: 'White prepares d4 so that cxd4 can be met by cxd4, keeping a full centre. Black hits back with 2...d5 or 2...Nf6.' },
  { id: 'closedsicilian', parent: 'sicilian', group: 'semi', name: 'Closed Sicilian and Grand Prix (2.Nc3)', moves: '1. e4 c5 2. Nc3', eco: 'B23–B26',
    idea: 'White avoids the open centre: g3 and Bg2 (Closed) or f4 (Grand Prix) for a kingside attack.' },
  { id: 'najdorf', parent: 'sicilian', group: 'semi', name: 'Najdorf (5...a6)', moves: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6', eco: 'B90–B99', core: true,
    idea: 'The flexible ...a6 keeps Nb5 and Bb5 out and prepares ...e5 or ...e6 and ...b5. White chooses the English Attack (Be3, f3, Qd2, g4), 6.Bg5 or 6.Be2.' },
  { id: 'dragon', parent: 'sicilian', group: 'semi', name: 'Dragon (5...g6)', moves: '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 g6', eco: 'B70–B79', core: true,
    idea: 'The fianchettoed bishop bites down the long diagonal. Against the Yugoslav Attack (Be3, f3, Qd2, O-O-O, h4) it is a race of opposite-side attacks; ...Rxc3 exchange sacrifices are typical.' },
  { id: 'sveshnikov', parent: 'sicilian', group: 'semi', name: 'Sveshnikov (5...e5)', moves: '1. e4 c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 e5', eco: 'B33', core: true,
    idea: 'Black accepts a d5 hole and a backward d-pawn for activity and the bishop pair (after Bg5xf6). Key fights: the d5 square and ...f5.' },
  { id: 'sicilian-e6', parent: 'sicilian', group: 'semi', name: 'Taimanov and Kan (2...e6)', moves: '1. e4 c5 2. Nf3 e6 3. d4 cxd4 4. Nxd4', key: 3, eco: 'B40–B49',
    idea: 'Flexible setups with ...e6, ...a6 and ...Qc7; Black delays ...d6 and keeps options for the pieces.' },
  { id: 'french', group: 'semi', name: 'French Defence', moves: '1. e4 e6', eco: 'C00–C19', core: true,
    idea: 'Black challenges e4 with ...d5 behind a solid chain. Plans revolve around the pawn chain: Black attacks its base with ...c5 and ...f6; the c8 bishop is Black\'s problem piece.' },
  { id: 'frenchadvance', parent: 'french', group: 'semi', name: 'Advance (3.e5)', moves: '1. e4 e6 2. d4 d5 3. e5', eco: 'C02', core: true,
    idea: 'White grabs space and defends d4 with c3 and Nf3. Black attacks d4 with ...c5, ...Nc6 and ...Qb6.' },
  { id: 'winawer', parent: 'french', group: 'semi', name: 'Winawer (3.Nc3 Bb4)', moves: '1. e4 e6 2. d4 d5 3. Nc3 Bb4', eco: 'C15–C19', core: true,
    idea: 'Black pins the knight and gives the bishop pair for a damaged White queenside after ...Bxc3+ bxc3. Sharp: White attacks g7, Black hits c3 and d4.' },
  { id: 'frenchclassical', parent: 'french', group: 'semi', name: 'Classical and Steinitz (3.Nc3 Nf6)', moves: '1. e4 e6 2. d4 d5 3. Nc3 Nf6', eco: 'C11–C14',
    idea: '4.Bg5 or 4.e5 Nfd7 (Steinitz) with f4. Black plays ...c5 and ...Nc6 against the centre.' },
  { id: 'tarrasch', parent: 'french', group: 'semi', name: 'Tarrasch (3.Nd2)', moves: '1. e4 e6 2. d4 d5 3. Nd2', eco: 'C03–C09', core: true,
    idea: 'Avoids the Winawer pin. 3...c5 often leaves Black an isolated d-pawn; 3...Nf6 leads to closed chains.' },
  { id: 'carokann', group: 'semi', name: 'Caro-Kann Defence', moves: '1. e4 c6', eco: 'B10–B19', core: true,
    idea: 'Like the French but the c8 bishop gets out before ...e6. Very solid; White plays for space (Advance) or development (Classical).' },
  { id: 'ckadvance', parent: 'carokann', group: 'semi', name: 'Advance (3.e5)', moves: '1. e4 c6 2. d4 d5 3. e5', eco: 'B12', core: true,
    idea: 'After 3...Bf5 White develops (Short system: Nf3, Be2, O-O) or attacks the bishop with g4 and h4. Black plays ...e6, ...c5.' },
  { id: 'ckclassical', parent: 'carokann', group: 'semi', name: 'Classical (4...Bf5)', moves: '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5', eco: 'B18–B19', core: true,
    idea: 'Ng3 kicks the bishop; h4–h5 gains space. Black castles queenside or short behind a very solid structure.' },
  { id: 'ckkarpov', parent: 'carokann', group: 'semi', name: 'Karpov Variation (4...Nd7)', moves: '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nd7', eco: 'B17',
    idea: 'Black prepares ...Ngf6 so that a trade on f6 leaves the pawns healthy. Know the 5.Ng5 lines: ...h6 too early allows Nxe6.' },
  { id: 'cktartakower', parent: 'carokann', group: 'semi', name: 'Tartakower (5...exf6)', moves: '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nf6 5. Nxf6+ exf6', eco: 'B15',
    idea: 'Black accepts doubled f-pawns for easy development and a safe king. White\'s long-term asset is the queenside pawn majority.' },
  { id: 'ckexchange', parent: 'carokann', group: 'semi', name: 'Exchange (3.exd5)', moves: '1. e4 c6 2. d4 d5 3. exd5', eco: 'B13–B14',
    idea: 'A clear structure: White has the half-open e-file and the e5 square, Black has the half-open c-file and the minority attack with ...b5-b4.' },
  { id: 'ckpanov', parent: 'ckexchange', group: 'semi', name: 'Panov Attack (4.c4)', moves: '1. e4 c6 2. d4 d5 3. exd5 cxd5 4. c4', eco: 'B13–B14',
    idea: 'White opens the game like a Queen\'s Gambit and often gets an isolated d-pawn with active pieces. Black blockades d5 and trades.' },
  { id: 'cktwoknights', parent: 'carokann', group: 'semi', name: 'Two Knights (2.Nc3 and 3.Nf3)', moves: '1. e4 c6 2. Nc3 d5 3. Nf3', eco: 'B10–B11',
    idea: 'White develops before playing d4. Black\'s reliable answer is 3...Bg4; copying the Classical with ...dxe4 and ...Bf5 is risky.' },
  { id: 'ckfantasy', parent: 'carokann', group: 'semi', name: 'Fantasy (3.f3)', moves: '1. e4 c6 2. d4 d5 3. f3', eco: 'B12',
    idea: 'White props up e4 with a pawn at the cost of a looser king. Black can strike with 3...dxe4 4.fxe4 e5.' },
  { id: 'scandinavian', group: 'semi', name: 'Scandinavian Defence', moves: '1. e4 d5', eco: 'B01', core: true,
    idea: 'Black takes on e4 at once. After 2.exd5 Qxd5 3.Nc3 the queen moves again (...Qa5, ...Qd6); Black aims for a Caro-Kann-like structure with fast development.' },
  { id: 'pirc', group: 'semi', name: 'Pirc Defence', moves: '1. e4 d6 2. d4 Nf6 3. Nc3 g6', key: 1, eco: 'B07–B09', core: true,
    idea: 'A hypermodern defence: let White build a centre, then strike it with ...c5 or ...e5. White chooses the Austrian Attack (f4) or the 150 Attack (Be3, Qd2).' },
  { id: 'modern', group: 'semi', name: 'Modern Defence', moves: '1. e4 g6', eco: 'B06',
    idea: 'Like the Pirc with ...Nf6 delayed, keeping options of ...c6 and ...d5 or ...a6 and ...b5.' },
  { id: 'alekhine', group: 'semi', name: 'Alekhine Defence', moves: '1. e4 Nf6', eco: 'B02–B05', core: true,
    idea: 'Black provokes e5 and chases the knight to tempt White into overextending, then attacks the big centre (Four Pawns, Exchange or Modern 4.Nf3).' },
  { id: 'nimzowitsch', group: 'semi', name: 'Rare replies (1...Nc6, 1...b6, 1...a6)', moves: '1. e4 Nc6', eco: 'B00',
    idea: 'Offbeat defences. Take the centre with d4 and develop normally.' },

  // ---- 1.d4 d5 --------------------------------------------------------------------------------
  { id: 'qg', group: 'closed', name: "Queen's Gambit", moves: '1. d4 d5 2. c4', eco: 'D06–D69', core: true,
    idea: 'White offers the c-pawn to deflect Black\'s d-pawn from the centre. Black either holds d5 (Declined, Slav) or takes and gives the centre back for free development (Accepted).' },
  { id: 'qgd', parent: 'qg', group: 'closed', name: "Queen's Gambit Declined (2...e6)", moves: '1. d4 d5 2. c4 e6', eco: 'D30–D69', core: true,
    idea: 'Rock solid. The c8 bishop is shut in; Black frees the game with ...c5 or ...e5. Learn the Carlsbad structure (Exchange: minority attack with b4–b5).' },
  { id: 'qga', parent: 'qg', group: 'closed', name: "Queen's Gambit Accepted (2...dxc4)", moves: '1. d4 d5 2. c4 dxc4', eco: 'D20–D29', core: true,
    idea: 'Black takes the pawn but does not try to keep it; it plays ...e6, ...c5 and ...a6 for free development while White recovers on c4.' },
  { id: 'slav', parent: 'qg', group: 'closed', name: 'Slav (2...c6)', moves: '1. d4 d5 2. c4 c6', eco: 'D10–D19', core: true,
    idea: 'Holds d5 with the c-pawn so the c8 bishop can come out to f5 or g4. Solid with clear plans.' },
  { id: 'semislav', parent: 'slav', group: 'closed', name: 'Semi-Slav', moves: '1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 e6', eco: 'D43–D49',
    idea: 'Black combines ...c6 and ...e6: very sharp (Meran with ...dxc4 and ...b5, Botvinnik, Moscow).' },
  { id: 'londond5', group: 'closed', name: 'London and other 1.d4 d5 systems', moves: '1. d4 d5 2. Bf4', eco: 'D00–D05', core: true,
    idea: 'White sets up Bf4, e3, c3 and Nbd2 without c4: a reliable structure with few forcing lines. Black does best with ...c5 and ...Qb6 against b2.' },

  // ---- 1.d4 Nf6 -------------------------------------------------------------------------------
  { id: 'kid', group: 'indian', name: "King's Indian Defence", moves: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6', eco: 'E70–E99', core: true, focus: 'black',
    idea: 'Black lets White take the centre, fianchettoes, castles and strikes back with ...e5 (or ...c5). When White closes the centre with d5, Black attacks on the kingside with ...f5–f4 and ...g5 while White breaks with c5 on the queenside.' },
  { id: 'kid-classical', parent: 'kid', group: 'indian', name: 'Classical (5.Nf3 O-O 6.Be2 e5)', moves: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Nf3 O-O 6. Be2 e5', eco: 'E90–E99', core: true, focus: 'black',
    idea: 'The main line. After 7.O-O Nc6 8.d5 Ne7 the Mar del Plata: Black attacks with ...Nd7/...Ne8, ...f5, ...f4, ...g5–g4; White races with c5 (9.Ne1, 9.b4 Bayonet, 9.Nd2).' },
  { id: 'kid-samisch', parent: 'kid', group: 'indian', name: 'Sämisch (5.f3)', moves: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. f3', eco: 'E80–E89', core: true, focus: 'black',
    idea: 'f3 supports e4 and prepares Be3, Qd2, O-O-O and g4–h4. Black hits back in the centre with ...e5 or ...c5 (often as a pawn sacrifice) before White\'s attack starts.' },
  { id: 'kid-fourpawns', parent: 'kid', group: 'indian', name: 'Four Pawns (5.f4)', moves: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. f4', eco: 'E76–E79', focus: 'black',
    idea: 'The biggest centre. Black undermines it at once with ...c5 and ...e6 (Benoni structures) and looks for ...b5 or a timely ...Ng4.' },
  { id: 'kid-averbakh', parent: 'kid', group: 'indian', name: 'Averbakh (5.Be2 O-O 6.Bg5)', moves: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. Be2 O-O 6. Bg5', eco: 'E73–E75', focus: 'black',
    idea: 'Bg5 hinders ...e5. Black answers 6...c5 (or ...Na6, ...h6) and fights on the dark squares.' },
  { id: 'kid-h3', parent: 'kid', group: 'indian', name: 'Makogonov (5.h3)', moves: '1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6 5. h3', eco: 'E71', focus: 'black',
    idea: 'h3 stops ...Ng4 and prepares Be3 and g4. Black plays ...O-O and ...e5 or ...c5, or ...Na6.' },
  { id: 'kid-fianchetto', parent: 'kid', group: 'indian', name: 'Fianchetto (g3)', moves: '1. d4 Nf6 2. c4 g6 3. Nf3 Bg7 4. g3', also: ['1. d4 Nf6 2. c4 g6 3. Nf3 Bg7 4. g3 O-O 5. Bg2 d6 6. O-O'], eco: 'E60–E69', core: true, focus: 'black',
    idea: 'White fianchettoes too and keeps the centre fluid. Black plays ...d6, ...Nbd7 (or ...Nc6) and ...e5, with ...c6 and ...Qb6 or ...a5 ideas.' },
  { id: 'kid-english', parent: 'kid', group: 'indian', name: 'King\'s Indian vs 1.c4 and 1.Nf3', moves: '1. c4 Nf6 2. Nc3 g6', eco: 'A15–A16', focus: 'black',
    idea: 'The same setup against the English and Réti: ...g6, ...Bg7, ...O-O, ...d6 and ...e5. Watch for White\'s Botvinnik setup (e4, Nge2) and for transpositions into the main lines.' },
  { id: 'd4-systems', group: 'indian', name: 'Systems without c4 (London, Torre, Colle, Trompowsky)', moves: '1. d4 Nf6 2. Nf3', eco: 'A45–A48, D00–D05', focus: 'black',
    idea: 'White avoids the main lines with a fixed setup. With a King\'s Indian setup Black plays ...d6 and ...e5 or ...c5 and ...Qb6, and knows the plan against each bishop placement.' },
  { id: 'london', parent: 'd4-systems', group: 'indian', name: 'London (2.Bf4)', moves: '1. d4 Nf6 2. Bf4', eco: 'A45–A48', core: true, focus: 'black',
    idea: 'Against the KID setup White keeps the bishop outside the pawn chain. Black plays ...c5 and ...Qb6, or ...Nh5 to win the bishop pair.' },
  { id: 'jobava', parent: 'd4-systems', group: 'indian', name: 'Jobava London and Barry (Nc3 with Bf4)', moves: '1. d4 Nf6 2. Nc3', eco: 'A45, D00–D01', focus: 'black',
    idea: 'Nc3 and Bf4 aim at c7 and Nb5 tricks. Black plays ...d5 and ...c5 or a KID with ...d6 and ...e5.' },
  { id: 'trompowsky', parent: 'd4-systems', group: 'indian', name: 'Trompowsky (2.Bg5)', moves: '1. d4 Nf6 2. Bg5', eco: 'A45', core: true, focus: 'black',
    idea: 'White offers to double Black\'s pawns with Bxf6. Black chooses ...Ne4, ...e6 or ...g6 (accepting ...exf6 for the bishop pair).' },
  { id: 'grunfeld', group: 'indian', name: 'Grünfeld Defence', moves: '1. d4 Nf6 2. c4 g6 3. Nc3 d5', eco: 'D70–D99', core: true,
    idea: 'The KID\'s sharper cousin: Black lets White build a big centre (Exchange 4.cxd5 Nxd5 5.e4) and attacks it with ...Bg7, ...c5 and ...Nc6.' },
  { id: 'nimzo', group: 'indian', name: 'Nimzo-Indian Defence', moves: '1. d4 Nf6 2. c4 e6 3. Nc3 Bb4', eco: 'E20–E59', core: true,
    idea: 'The pin on c3 controls e4. Black is often ready to give the bishop pair to double White\'s c-pawns; White chooses 4.Qc2, 4.e3 (Rubinstein) or 4.f3.' },
  { id: 'qid', group: 'indian', name: "Queen's Indian Defence", moves: '1. d4 Nf6 2. c4 e6 3. Nf3 b6', eco: 'E12–E19', core: true,
    idea: 'Black controls e4 with the fianchettoed light-squared bishop. Positional and solid; 4.g3 Ba6 is a main line.' },
  { id: 'catalan', group: 'indian', name: 'Catalan', moves: '1. d4 Nf6 2. c4 e6 3. g3', eco: 'E00–E09', core: true,
    idea: 'White fianchettoes against the queenside: the Bg2 presses b7 and the long diagonal. Black either takes on c4 (Open) or holds d5 (Closed).' },
  { id: 'benoni', group: 'indian', name: 'Benoni and Benko (2...c5)', moves: '1. d4 Nf6 2. c4 c5', eco: 'A56–A79', core: true,
    idea: 'After 3.d5 Black gets an unbalanced game: the Modern Benoni (...e6, queenside majority, ...b5) or the Benko gambit (...b5 for long-term queenside pressure).' },

  // ---- Flank and other ------------------------------------------------------------------------
  { id: 'english', group: 'flank', name: 'English Opening', moves: '1. c4', eco: 'A10–A39', core: true,
    idea: 'White controls d5 from the side. Often a reversed Sicilian (1...e5) or a transposition to 1.d4 openings.' },
  { id: 'reti', group: 'flank', name: 'Réti Opening', moves: '1. Nf3', eco: 'A04–A09', core: true,
    idea: 'Flexible development that keeps 1.d4 and 1.c4 lines in reserve; the King\'s Indian Attack (g3, Bg2, d3, e4) is a full system.' },
  { id: 'dutch', group: 'flank', name: 'Dutch Defence', moves: '1. d4 f5', eco: 'A80–A99', core: true,
    idea: 'Black controls e4 with the f-pawn and aims for kingside play (Leningrad with ...g6, Stonewall with ...d5 and ...e6).' },
  { id: 'bird', group: 'flank', name: "Bird's Opening", moves: '1. f4', eco: 'A02–A03',
    idea: 'A reversed Dutch. 1...d5 is solid; From\'s Gambit 1...e5 is sharp.' },
  { id: 'larsen', group: 'flank', name: "Larsen's Opening (1.b3)", moves: '1. b3', eco: 'A01',
    idea: 'An early fianchetto against e5 and the long diagonal.' },
  { id: 'rarefirst', group: 'flank', name: 'Other first moves (1.g3, 1.d3, 1.e3 and more)', moves: '1. g3', also: ['1. b4', '1. Nc3', '1. d3', '1. e3', '1. h4', '1. g4'], eco: 'A00',
    idea: 'White gives up the first claim on the centre. Take it with ...e5 or ...d5, develop and castle.' },
];

const byId = new Map(SECTIONS.map((s) => [s.id, s]));
export function section(id) { return byId.get(id) || null; }
export function children(id) { return SECTIONS.filter((s) => s.parent === id); }
export function ancestors(id) {
  const out = [];
  for (let s = section(id); s && s.parent; s = section(s.parent)) out.unshift(section(s.parent));
  return out;
}

// Position of each section, computed once.
let keyIndex = null;
function sectionKeys() {
  if (keyIndex) return keyIndex;
  keyIndex = new Map();
  const play = (moves) => {
    const ch = new Chess();
    for (const san of moves.replace(/\d+\.(\.\.)?/g, ' ').trim().split(/\s+/)) ch.move(san);
    return ch.fen();
  };
  for (const s of SECTIONS) {
    s.fen = play(s.moves);
    keyIndex.set(fenKey(s.fen), s);
    // `also`: a later position most move orders reach (the tabiya), so transpositions that
    // skip the defining position are still placed here.
    for (const m of s.also || []) keyIndex.set(fenKey(play(m)), s);
  }
  return keyIndex;
}
export function sectionFen(id) { sectionKeys(); return section(id)?.fen || null; }
export function sectionAt(fen) { return sectionKeys().get(fenKey(fen)) || null; }

// The section a tree belongs to: the deepest section position on its trunk (the moves every
// line shares), or failing that, on its main line within the first 30 plies.
export function classifyTree(root) {
  const keys = sectionKeys();
  let best = null;
  for (let n = root; ; n = n.children[0]) {
    const s = keys.get(fenKey(n.fen));
    if (s) best = s;
    if (n.children.length !== 1) break;
  }
  if (best) return best;
  // The lines split before reaching any section (e.g. a chapter of Black's 2nd-move
  // alternatives): use the main line.
  const line = sectionsOnLine(root);
  return line.length ? line.at(-1) : null;
}

// Every section a single game passes through (for listing games under each section).
export function sectionsOnLine(root, maxPly = 30) {
  const keys = sectionKeys();
  const out = [];
  for (const m of mainline(root).slice(0, maxPly + 1)) { const s = keys.get(fenKey(m.fen)); if (s) out.push(s); }
  return out;
}

// ---- Display helpers --------------------------------------------------------------------

// The moves that define a section, as SAN.
export function sectionSans(s) {
  return s.moves.replace(/\d+\.(\.\.)?/g, ' ').trim().split(/\s+/);
}

// Names without a trailing move hint such as "(2.Nc3)" or "(g3)": the map shows the moves
// on their own line. Descriptive brackets ("(Spanish)", lists with commas) stay.
export function displayName(s) {
  return s.name.replace(/\s*\(([^)]*)\)$/, (all, inner) => (/,/.test(inner) || !/^(\d|[a-hNBRQKO])/.test(inner) || /\b(with|and|other)\b/.test(inner) ? all : '')) || s.name;
}

// Moves split for display: [{text, part}] where part is 'parent' (the moves of the section
// above), 'new' (the moves that lead here) or 'key' (the move that defines the opening: the
// last one, unless the section says otherwise with `key`, an index into its moves).
export function movesParts(s) {
  const sans = sectionSans(s);
  const parent = s.parent ? sectionSans(section(s.parent)) : [];
  const shared = parent.length <= sans.length && parent.every((m, i) => sans[i] === m) ? parent.length : 0;
  return sans.map((san, i) => ({
    text: `${i % 2 === 0 ? `${i / 2 + 1}.` : ''}${san}`,
    part: i === (s.key ?? sans.length - 1) ? 'key' : i < shared ? 'parent' : 'new',
  }));
}

// Sections that match typed moves ("e4 c5 Nf3 d6", "1.d4 Nf6 2.c4"): those whose defining
// moves start with what was typed, and those the typed line passes through.
export function sectionsByMoves(query) {
  const typed = query.replace(/\d+\.(\.\.)?/g, ' ').replace(/[+#!?]/g, '').trim().split(/\s+/).filter(Boolean);
  if (!typed.length || !typed.every((t) => /^([NBRQK]?[a-h]?[1-8]?x?[a-h][1-8](=[NBRQ])?|O-O(-O)?)$/.test(t))) return null;
  const hits = new Set();
  for (const s of SECTIONS) {
    const sans = sectionSans(s);
    const n = Math.min(sans.length, typed.length);
    if (sans.slice(0, n).every((m, i) => m === typed[i])) hits.add(s.id);
  }
  return hits;
}
