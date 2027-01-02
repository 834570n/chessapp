// The sample review on an empty My Games page: a real game between two club players (Lichess, CC0), without
// their names, reviewed by Stockfish as the app reviews yours.
//
//   node scripts/build-sample.mjs            writes public/data/sample-game.json
//   node scripts/build-sample.mjs "e4 e5 …"  shows the key moments of another game instead
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { writeFileSync } from 'node:fs';
import { analyzeGameMoves, gameNodes } from '../src/chesscom.js';
import { keyMoments, reviewGame } from '../src/review.js';

const MOVES = 'e4 e5 Nf3 Nc6 Bc4 Bc5 Nc3 a6 a3 b5 Ba2 Bb7 O-O Nf6 d3 O-O Bg5 h6 Bh4 Ne7 Bxf6 gxf6 d4 exd4 Nxd4 d5 Nf5 Nxf5 exf5 d4 Qg4+ Kh7 Ne4 Bb6 Rad1 Re8 Bxf7 Rxe4 Qg6+ Kh8 Qxh6#';
const moves = process.argv[2] || MOVES;

const p = spawn(process.execPath, [createRequire(import.meta.url).resolve('stockfish/bin/stockfish-19-lite-single.js')], { stdio: ['pipe', 'pipe', 'ignore'] });
const lines = createInterface({ input: p.stdout })[Symbol.asyncIterator]();
const say = (x) => p.stdin.write(`${x}\n`);
const until = async (word, each = () => {}) => { for (;;) { const { value, done } = await lines.next(); if (done) throw new Error('the engine stopped'); each(value); if (value.startsWith(word)) return; } };
say('uci'); await until('uciok');
// What src/engine.js gives for a position: [{score, mate, pv}], the score in pawns as White sees it.
const engine = { async analyse(fen, { depth }) {
  const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
  let top = null;
  say(`position fen ${fen}`); say(`go depth ${depth}`);
  await until('bestmove', (l) => {
    const m = / score (cp|mate) (-?\d+)(?! (?:lower|upper)bound).* pv (.+)/.exec(l);
    if (!m) return;
    const n = Number(m[2]);
    top = { score: sign * (m[1] === 'cp' ? n / 100 : n > 0 ? 100 : -100), pv: m[3].split(' '), ...(m[1] === 'mate' ? { mate: n } : {}) };
  });
  return [top];
} };

const result = /#$/.test(moves) ? (moves.split(' ').length % 2 ? '1-0' : '0-1') : '*';
const pgn = `[White "You"]\n[Black "Opponent"]\n[Result "${result}"]\n\n${moves.split(' ').map((m, i) => (i % 2 ? m : `${i / 2 + 1}. ${m}`)).join(' ')} ${result}\n`;
const analysis = await analyzeGameMoves(engine, { id: 'sample', pgn, myColor: 'white' }, { depth: 14, save: async () => {} });
say('quit');
delete analysis.at;
if (process.argv[2]) {
  for (const k of keyMoments(reviewGame(gameNodes(pgn), analysis, 'white').moments)) console.log(k.ply, k.san, k.severity, k.mine ? 'mine' : 'theirs', '|', k.text, '|', k.better || '');
} else writeFileSync('public/data/sample-game.json', `${JSON.stringify({ pgn, analysis })}\n`);
