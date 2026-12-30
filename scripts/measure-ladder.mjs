// Plays an opponent of the ladder (src/ladder.js) against Stockfish limited to a rating, or against another
// opponent of the ladder, and prints how it scored:
//   node scripts/measure-ladder.mjs 1000 sf1320 60     (60 seconds; run a few at once for more games)
//   node scripts/measure-ladder.mjs 800 700 60
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { Chess } from 'chess.js';
import { parseInfo } from '../src/engine.js';
import { ladderMove } from '../src/ladder.js';

const [a = '1000', b = 'sf1320', seconds = '60'] = process.argv.slice(2);
const file = createRequire(import.meta.url).resolve('stockfish/bin/stockfish-19-lite-single.js');

function start(options = {}) {
  const p = spawn('node', [file]);
  let rest = '';
  let onLine = () => {};
  p.stdout.on('data', (d) => { const parts = (rest + d).split('\n'); rest = parts.pop(); parts.forEach((l) => onLine(l.trim())); });
  const send = (s) => p.stdin.write(`${s}\n`);
  for (const [k, v] of Object.entries(options)) send(`setoption name ${k} value ${v}`);
  const go = (fen, how, multipv = 1) => new Promise((done) => {
    const lines = new Map();
    onLine = (l) => {
      const info = parseInfo(l);
      if (info?.pv && !info.bound) lines.set(info.multipv, info);
      if (l.startsWith('bestmove')) done({ best: l.split(' ')[1], lines: [...lines.values()] });
    };
    send(`setoption name MultiPV value ${multipv}`);
    send(`position fen ${fen}`);
    send(`go ${how}`);
  });
  return { go, quit: () => p.kill() };
}

function player(name) {
  const limited = name.startsWith('sf');
  const engine = start(limited ? { UCI_LimitStrength: 'true', UCI_Elo: name.slice(2) } : {});
  const analyse = async (fen, { depth, multipv }) => (await engine.go(fen, `depth ${depth}`, multipv)).lines;
  return { quit: engine.quit, move: async (chess) => (limited ? (await engine.go(chess.fen(), 'movetime 40')).best : ladderMove({ chess, elo: Number(name), analyse })) };
}

const [one, two] = [player(a), player(b)];
const until = Date.now() + 1000 * Number(seconds);
const score = { won: 0, drawn: 0, lost: 0 };
for (let n = 0; Date.now() < until; n++) {
  const chess = new Chess();
  const white = n % 2 ? two : one;
  while (!chess.isGameOver() && chess.history().length < 240) {
    const m = await ((chess.turn() === 'w') === (white === one) ? one : two).move(chess);
    chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
  }
  score[!chess.isCheckmate() ? 'drawn' : (chess.turn() === 'b') === (white === one) ? 'won' : 'lost']++;
}
const games = score.won + score.drawn + score.lost;
console.log(`${a} against ${b}: ${score.won} won, ${score.drawn} drawn, ${score.lost} lost (${Math.round(100 * (score.won + score.drawn / 2) / games)}%)`);
one.quit(); two.quit();
