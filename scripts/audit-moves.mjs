// Checks every move the app teaches you to play (the lines in guides.pgn and lines.pgn, and your
// two repertoire files): what Stockfish thinks it gives away against its own first choice, and how
// often masters play it.
//
//   node scripts/audit-moves.mjs engine [nodes]     Stockfish's answers
//   node scripts/audit-moves.mjs masters            the Lichess masters database's answers
//   node scripts/audit-moves.mjs report [loss]      moves that lose at least `loss` centipawns
//                                                   (default 30), or that masters avoid
//
// The first two can run side by side. Answers are cached in .audit-evals.json and
// .book-masters.json, so a second run only asks for what is new. A run of `engine` with more
// nodes looks again only at the moves that seemed to lose something.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { Chess } from 'chess.js';
import { readCourse } from './course-lines.mjs';
import { parsePgnFile, walkTree, fenKey } from '../src/pgn.js';
import { enginePath, startEngine } from './book/engine.mjs';
import { save, statsAt } from './book/masters.mjs';

const CACHE = '.audit-evals.json';
const [mode = 'report', arg] = process.argv.slice(2);
const read = (name) => readFileSync(`public/data/${name}.pgn`, 'utf8');

// position and move -> { side, fen, uci, san, path, lines }
export function ownMoves() {
  const out = new Map();
  const add = (side, fen, uci, san, path, line) => {
    const key = `${fenKey(fen)}|${uci}`;
    if (!out.has(key)) out.set(key, { key, side, fen, uci, san, path, lines: [] });
    out.get(key).lines.push(line);
  };
  for (const l of readCourse(read)) {
    let fen = new Chess().fen();
    l.steps.forEach((s, i) => {
      if (s.mine) add(l.side, fen, s.uci, s.san, l.steps.slice(0, i + 1).map((x) => x.san).join(' '), l.id);
      fen = s.fen;
    });
  }
  for (const [file, side] of [['repertoire_white', 'white'], ['repertoire_black', 'black']]) {
    for (const g of parsePgnFile(read(file))) {
      walkTree(g.root, (n) => {
        if (!n.parent || n.parent.fen.split(' ')[1] !== side[0]) return;
        const path = [];
        for (let x = n; x.parent; x = x.parent) path.unshift(x.san);
        add(side, n.parent.fen, n.uci, n.san, path.join(' '), `chapter: ${g.headers.Event}`);
      });
    }
  }
  return [...out.values()];
}

if (process.argv[1]?.endsWith('audit-moves.mjs')) {
  const moves = ownMoves();
  const evals = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
  const lossOf = (e) => (e ? Math.max(0, e.best - e.played) : null);

  if (mode === 'engine') {
    const nodes = Number(arg) || 300000;
    const deeper = nodes > 300000;
    const todo = moves.filter((m) => !(evals[m.key]?.nodes >= nodes) && (!deeper || !evals[m.key] || lossOf(evals[m.key]) >= 20));
    const total = todo.length;
    console.log(`${moves.length} moves, ${total} to look at`);
    const path = enginePath();
    await Promise.all(Array.from({ length: cpus().length }, async () => {
      const engine = startEngine(path);
      while (todo.length) {
        const m = todo.shift();
        const sign = m.side === 'white' ? 1 : -1;
        const first = await engine.evaluate(m.fen, nodes);
        const played = first.best === m.uci ? first : await engine.evaluate(m.fen, nodes, m.uci);
        // Scores are from your side: what the best move is worth, and what yours is.
        evals[m.key] = { best: sign * first.cp, bestMove: first.best, played: sign * played.cp, nodes };
        if (todo.length % 50 === 0) { writeFileSync(CACHE, JSON.stringify(evals)); console.log(`${total - todo.length}/${total}`); }
      }
      engine.quit();
    }));
    writeFileSync(CACHE, JSON.stringify(evals));
  } else if (mode === 'masters') {
    const fens = [...new Map(moves.map((m) => [fenKey(m.fen), m.fen])).values()];
    for (const [i, fen] of fens.entries()) { await statsAt(fen); if (i % 100 === 0) console.log(`${i}/${fens.length}`); }
    save();
  } else {
    const limit = Number(arg) || 30;
    const rows = [];
    for (const m of moves) {
      const e = evals[m.key];
      const s = await statsAt(m.fen);
      const total = s.w + s.d + s.b;
      const n = s.moves.find(([san]) => san.replace(/[+#]/, '') === m.san.replace(/[+#]/, ''))?.[1] || 0;
      const rare = total >= 50 && n / total < 0.05 && n < 50;
      if (!e || (lossOf(e) < limit && !rare)) continue;
      const best = new Chess(m.fen).move({ from: e.bestMove.slice(0, 2), to: e.bestMove.slice(2, 4), promotion: e.bestMove[4] }).san;
      rows.push({ loss: lossOf(e), text: `-${lossOf(e)}  ${m.path}  [${e.played} against ${e.best} for ${best}; ${m.side}] masters ${n} of ${total}: ${s.moves.slice(0, 4).map((x) => x.join(' ')).join(', ')} | ${[...new Set(m.lines)].slice(0, 4).join('; ')}` });
    }
    rows.sort((a, b) => b.loss - a.loss);
    for (const r of rows) console.log(r.text);
    console.log(`${moves.length} moves, ${rows.length} listed`);
  }
}
