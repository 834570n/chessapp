// Finds real master games for the lines of the opening tables and writes them, with all their
// moves, to public/data/book-games.json. Everything comes from the Lichess masters database.
//
//   node scripts/book/build-games.mjs
//
// Each line gets up to two games: one from before 2000 and one from since. A game has to follow
// the line past the point where the line leaves the other lines of its table; the games that
// follow it furthest win, then those with a winner, then the best-rated players.
import { writeFileSync } from 'node:fs';
import { chapter, sansOf } from '../../src/bookChapters.js';
import { fenKey, mainline, parseGame } from '../../src/pgn.js';
import { readLines } from './lines.mjs';
import { gamesAt, pgnOf, save } from './masters.mjs';

const ERAS = ['&until=1999', '&since=2000'];
const shared = (a, b) => { let n = 0; while (n < a.length && a[n] === b[n]) n++; return n; };

const games = {};
const lines = {};
let without = 0;
for (const [id, columns] of readLines()) {
  const used = new Set();
  lines[id] = [];
  for (const line of columns) {
    const own = Math.max(sansOf(chapter(id).moves).length, ...columns.filter((c) => c !== line).map((c) => Math.min(shared(c.sans, line.sans) + 1, line.sans.length)));
    const found = [];
    for (const era of ERAS) {
      for (let ply = line.sans.length; ply >= own; ply--) {
        const list = (await gamesAt(line.fens[ply - 1], era)).filter((g) => !used.has(g.id));
        if (!list.length) continue;
        const pick = list.slice(0, 6).find((g) => g.winner) || list[0];
        used.add(pick.id);
        const { headers, root } = parseGame(await pgnOf(pick.id));
        // The game may have reached the position by another road: count its own moves.
        const at = mainline(root).findIndex((n) => fenKey(n.fen) === fenKey(line.fens[ply - 1]));
        if (at < 0) throw new Error(`${pick.id} does not reach ${line.name}`);
        found.push([pick.id, at]);
        if (!games[pick.id]) {
          const sans = mainline(root).slice(1).map((n) => n.san);
          games[pick.id] = [headers.White, headers.Black, headers.Event.replace(/^\?$/, ''), (headers.Site || '').replace(/^\?$/, ''), Number(headers.Date.slice(0, 4)), headers.Result, sans.join(' ')];
        }
        break;
      }
    }
    if (!found.length) without++;
    lines[id].push(found);
  }
  process.stderr.write(`${id}\n`);
}
save();
writeFileSync('public/data/book-games.json', JSON.stringify({ games, lines }));
console.log(`${Object.keys(games).length} games; ${without} lines have none`);
