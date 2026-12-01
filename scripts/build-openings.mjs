// Builds public/data/openings.json from the Lichess chess-openings dataset (CC0):
// https://github.com/lichess-org/chess-openings
//
//   node scripts/build-openings.mjs <folder with a.tsv … e.tsv>
//
// Output maps a position key (FEN without move counters) to [eco, name].
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chess.js';

const dir = process.argv[2];
if (!dir) { console.error('usage: node scripts/build-openings.mjs <tsv folder>'); process.exit(1); }

const out = {};
let n = 0;
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  const rows = readFileSync(join(dir, `${f}.tsv`), 'utf8').trim().split('\n').slice(1);
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t');
    const ch = new Chess();
    ch.loadPgn(pgn);
    const key = ch.fen().split(' ').slice(0, 4).join(' ');
    // The dataset lists each position once; if two rows share one, keep the first.
    if (!out[key]) { out[key] = [eco, name]; n++; }
  }
}
writeFileSync('public/data/openings.json', JSON.stringify(out));
console.log(`${n} positions written to public/data/openings.json`);
