// Checks every move of the chapters in PGN files against the Lichess masters database:
// a move is flagged when masters rarely play it there (under 3% and under 25 games), so
// mistakes and dubious move orders in written repertoire stand out. Positions with too few
// master games to judge are reported as "thin".
//
//   node scripts/qa-lines.mjs public/data/repertoire_black.pgn [more.pgn …]
//
// Answers are cached in .qa-cache.json (one request at a time; waits out rate limits).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { parsePgnFile, walkTree, fenKey } from '../src/pgn.js';

const CACHE = '.qa-cache.json';
const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function masters(fen) {
  const k = fenKey(fen);
  if (cache[k]) return cache[k];
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&moves=30&topGames=0`);
    if (res.status === 429) { process.stderr.write('rate limited, waiting 60s\n'); await sleep(61000); continue; }
    if (!res.ok) throw new Error(`explorer ${res.status}`);
    const body = await res.json();
    const total = body.white + body.draws + body.black;
    cache[k] = { total, moves: body.moves.map((m) => ({ san: m.san, n: m.white + m.draws + m.black })) };
    writeFileSync(CACHE, JSON.stringify(cache));
    await sleep(350);
    return cache[k];
  }
  throw new Error('explorer kept rate limiting');
}

let flagged = 0, thin = 0, checked = 0;
for (const file of process.argv.slice(2)) {
  for (const g of parsePgnFile(readFileSync(file, 'utf8'))) {
    if (g.errors.length) { console.log(`ILLEGAL in ${g.headers.Event}: ${g.errors.join('; ')}`); flagged++; }
    const nodes = [];
    walkTree(g.root, (n) => { if (n.parent) nodes.push(n); });
    for (const n of nodes) {
      const data = await masters(n.parent.fen);
      checked++;
      const line = (() => { const p = []; for (let x = n; x.parent; x = x.parent) p.unshift(x.san); return p.join(' '); })();
      if (data.total < 25) { thin++; continue; }
      const m = data.moves.find((x) => x.san === n.san);
      const share = m ? m.n / data.total : 0;
      if (share < 0.03 && (!m || m.n < 25)) {
        flagged++;
        const top = data.moves.slice(0, 4).map((x) => `${x.san} ${Math.round((100 * x.n) / data.total)}%`).join(', ');
        console.log(`FLAG ${g.headers.Event}: ${line}  (${m ? m.n : 0} of ${data.total} games; masters play ${top})`);
      }
    }
  }
}
console.log(`\n${checked} moves checked, ${flagged} flagged, ${thin} in positions with under 25 master games`);
