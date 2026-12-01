// Fetches master games from the Lichess masters database by game id and writes them as a
// library PGN, with the opening name and ECO code filled in and a short factual note on
// the pawn breaks each side played (so you know what to watch for when playing through).
//
//   node scripts/fetch-master-games.mjs public/data/gm_kid.pgn <id> [<id> …]
//
// Ids come from the explorer's "Top games" (or https://lichess.org/<id> links of masters games).
import { readFileSync, writeFileSync } from 'node:fs';
import { parseGame, mainline, fenKey } from '../src/pgn.js';

const [out, ...ids] = process.argv.slice(2);
if (!out || !ids.length) { console.error('usage: node scripts/fetch-master-games.mjs <out.pgn> <id> …'); process.exit(1); }
const openings = JSON.parse(readFileSync('public/data/openings.json', 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Pawn moves that define plans in closed and semi-closed openings.
const BREAKS = {
  w: ['b4', 'c5', 'f4', 'f5', 'e5', 'd5', 'g4', 'h4', 'a4'],
  b: ['f5', 'f4', 'g5', 'g4', 'h5', 'c5', 'c6', 'b5', 'e4', 'd5', 'a5'],
};

async function fetchGame(id) {
  for (let i = 0; i < 4; i++) {
    const res = await fetch(`https://explorer.lichess.ovh/masters/pgn/${id}`);
    if (res.status === 429) { await sleep(61000); continue; }
    if (!res.ok) throw new Error(`${id}: ${res.status}`);
    return res.text();
  }
  throw new Error(`${id}: rate limited`);
}

const games = [];
for (const id of ids) {
  const text = (await fetchGame(id)).trim();
  const { headers, root } = parseGame(text);
  const nodes = mainline(root);
  let name = null;
  for (let i = nodes.length - 1; i >= 0 && !name; i--) name = openings[fenKey(nodes[i].fen)] || null;
  const seen = { w: [], b: [] };
  for (const n of nodes.slice(1, 81)) {
    const side = n.ply % 2 === 1 ? 'w' : 'b';
    const to = n.uci.slice(2, 4);
    if (/^[a-h]/.test(n.san) && BREAKS[side].includes(to) && !seen[side].some((s) => s.to === to)) {
      seen[side].push({ to, txt: `${side === 'b' ? '...' : ''}${to} (move ${Math.ceil(n.ply / 2)})` });
    }
  }
  const note = [
    name ? `${name[1]}.` : '',
    seen.w.length ? `White's pawn breaks: ${seen.w.map((s) => s.txt).join(', ')}.` : '',
    seen.b.length ? `Black's: ${seen.b.map((s) => s.txt).join(', ')}.` : '',
  ].filter(Boolean).join(' ');
  const extra = [name && !headers.ECO ? `[ECO "${name[0]}"]` : '', name ? `[Opening "${name[1]}"]` : ''].filter(Boolean).join('\n');
  const [head, moves] = text.split(/\n\n/);
  games.push(`${head}${extra ? `\n${extra}` : ''}\n\n{ ${note} } ${moves.trim()}`);
  console.log(`${id}: ${headers.White} - ${headers.Black} ${headers.Result} · ${name ? name[1] : '?'}`);
  await sleep(1200);
}
writeFileSync(out, `${games.join('\n\n')}\n`);
console.log(`${games.length} games written to ${out}`);
