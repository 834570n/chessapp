// Builds public/data/puzzles.json from Lichess puzzles (CC0, https://database.lichess.org/#puzzles).
//
//   node scripts/build-puzzles.mjs --fetch   gets puzzles from the Lichess API into a cache file
//   node scripts/build-puzzles.mjs           picks from the cache and writes the file
//   node scripts/build-puzzles.mjs --add     keeps every puzzle that is in the file and fills up, from the cache, the
//                                            openings that have fewer than they could (after adding one to path.js)
//
// The API gives up to 50 puzzles for an opening or an idea at a level. Every puzzle is played
// through to check it, and placed with an opening of the learning path by the moves of its game.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { START_FEN, treeFromMoves } from '../src/pgn.js';
import { sectionsOnLine } from '../src/openingMap.js';
import { PATH, unitOf } from '../src/path.js';
import { THEMES } from '../src/puzzles.js';

const CACHE = '.puzzle-cache.json'; // {[id]: {pgn, p: the API's puzzle}}
const MIN_PLAYS = 100; // with fewer, a puzzle's rating is a guess
const MAX_RATING = 1700;
const MAX_MOVES = 4; // moves of yours
const PER_UNIT = 170;
const PER_THEME = 170;

const OPENINGS = ['Italian_Game', 'Italian_Game_Evans_Gambit', 'Italian_Game_Two_Knights_Defense', 'Italian_Game_Giuoco_Piano', 'Italian_Game_Classical_Variation', 'Italian_Game_Scotch_Gambit', 'Italian_Game_Anti-Fried_Liver_Defense', 'Kings_Indian_Defense', 'Queens_Pawn_Game', 'Indian_Defense', 'Trompowsky_Attack', 'Rapport-Jobava_System', 'Sicilian_Defense', 'Sicilian_Defense_Alapin_Variation', 'French_Defense', 'French_Defense_Advance_Variation', 'Caro-Kann_Defense', 'Caro-Kann_Defense_Advance_Variation', 'Scandinavian_Defense', 'Scandinavian_Defense_Mieses-Kotroc_Variation', 'Ruy_Lopez', 'Scotch_Game', 'Four_Knights_Game', 'Three_Knights_Opening', 'Vienna_Game', 'Kings_Gambit', 'Kings_Gambit_Accepted', 'Bishops_Opening', 'Center_Game', 'Ponziani_Opening', 'Russian_Game', 'Philidor_Defense', 'Pirc_Defense', 'Modern_Defense', 'Alekhine_Defense', 'Nimzowitsch_Defense', 'Kings_Pawn_Game', 'Bird_Opening', 'Nimzo-Larsen_Attack', 'English_Opening',
  'Queens_Gambit_Declined', 'Queens_Gambit_Declined_Exchange_Variation', 'Queens_Gambit_Declined_Modern_Variation', 'Queens_Pawn_Game_Accelerated_London_System', 'Queens_Pawn_Game_London_System', 'Queens_Pawn_Game_Colle_System', 'Blackmar-Diemer_Gambit', 'Indian_Defense_London_System', 'Dutch_Defense', 'Benoni_Defense', 'Caro-Kann_Defense_Exchange_Variation', 'Caro-Kann_Defense_Classical_Variation', 'Caro-Kann_Defense_Two_Knights_Attack'];
const IDEAS = ['mix', ...THEMES.map((t) => t.id), 'opening', 'advancedPawn'];

const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
if (process.argv.includes('--fetch')) {
  const only = process.argv[process.argv.indexOf('--fetch') + 1]?.split(','); // some openings or ideas by name
  for (const angle of only || [...OPENINGS, ...IDEAS]) {
    for (const difficulty of ['easiest', 'easier', 'normal']) {
      const res = await fetch(`https://lichess.org/api/puzzle/batch/${angle}?nb=50&difficulty=${difficulty}`);
      if (res.status === 429) throw new Error('Lichess asks for a pause: run this again in a few minutes');
      if (res.ok) for (const { game, puzzle } of (await res.json()).puzzles) cache[puzzle.id] = { pgn: game.pgn, p: puzzle };
      writeFileSync(CACHE, JSON.stringify(cache));
      await new Promise((r) => { setTimeout(r, 2000); }); // be polite to the API
    }
    console.log(angle, Object.keys(cache).length);
  }
}

// A cached puzzle as the app needs it, or null if it does not fit or its moves do not work out.
function convert({ pgn, p }) {
  if (p.plays < MIN_PLAYS || p.rating > MAX_RATING || Math.ceil(p.solution.length / 2) > MAX_MOVES) return null;
  const sans = pgn.split(' ');
  if (sans.length !== p.initialPly + 1) return null;
  const game = new Chess(START_FEN);
  for (const san of sans.slice(0, -1)) game.move(san);
  const fen = game.fen();
  const m = game.move(sans.at(-1));
  const color = game.turn();
  try { for (const uci of p.solution) game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch (e) { return null; }
  if (p.solution.length % 2 === 0 || (p.themes.some((t) => /^mateIn/.test(t)) && !game.isCheckmate())) return null;
  const side = color === 'w' ? 'white' : 'black';
  const section = sectionsOnLine(treeFromMoves(sans.slice(0, 30))).at(-1)?.id;
  // unitOf puts what it does not know with the last opening of a colour: that is no opening of yours.
  const unit = section ? unitOf(side, section) : null;
  const known = unit && PATH.findLast((u) => u.side === side) !== unit ? unit : null;
  return { id: p.id, rating: p.rating, plays: p.plays, fen, moves: [m.from + m.to + (m.promotion || ''), ...p.solution].join(' '), themes: THEMES.map((t) => t.id).filter((t) => p.themes.includes(t)), unit: known?.id || null };
}

const all = Object.values(cache).map(convert).filter((p) => p && p.themes.length);
// The most played ones first, spread over the levels: ratings in steps of 100 take turns.
const spread = (list) => {
  const steps = new Map();
  for (const p of [...list].sort((a, b) => b.plays - a.plays)) { const k = Math.floor(p.rating / 100); if (!steps.has(k)) steps.set(k, []); steps.get(k).push(p); }
  const queues = [...steps.values()];
  const out = [];
  while (queues.some((q) => q.length)) for (const q of queues) if (q.length) out.push(q.shift());
  return out;
};
const chosen = new Set();
const adding = process.argv.includes('--add');
if (adding) {
  const old = JSON.parse(readFileSync('public/data/puzzles.json', 'utf8'));
  for (const [id, rating, fen, moves, ideas, at] of old.puzzles) chosen.add({ id, rating, fen, moves, themes: ideas.map((i) => old.themes[i]), unit: old.units[at] || null });
}
for (const u of PATH) {
  const have = new Set([...chosen].map((p) => p.id));
  const room = PER_UNIT - [...chosen].filter((p) => p.unit === u.id).length;
  for (const p of spread(all.filter((x) => x.unit === u.id && !have.has(x.id))).slice(0, adding ? Math.max(0, room) : PER_UNIT)) chosen.add(p);
}
if (!adding) for (const t of THEMES) for (const p of spread(all.filter((x) => x.themes.includes(t.id))).slice(0, PER_THEME)) chosen.add(p);
const themes = THEMES.map((t) => t.id);
const units = PATH.map((u) => u.id);
const puzzles = [...chosen].sort((a, b) => a.rating - b.rating || (a.id < b.id ? -1 : 1)).map((p) => [p.id, p.rating, p.fen, p.moves, p.themes.map((t) => themes.indexOf(t)), p.unit ? units.indexOf(p.unit) : -1]);
writeFileSync('public/data/puzzles.json', JSON.stringify({ source: 'Lichess puzzle database, CC0', themes, units, puzzles }));
const tally = (list, f) => JSON.stringify(Object.fromEntries(list.map((k) => [k, puzzles.filter((p) => f(p, k)).length])));
console.log(`${Object.keys(cache).length} fetched, ${all.length} usable, ${puzzles.length} chosen`);
console.log(tally(units, (p, k) => units[p[5]] === k));
console.log(tally(themes, (p, k) => p[4].some((i) => themes[i] === k)));
console.log(tally([4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], (p, k) => Math.floor(p[1] / 100) === k));
