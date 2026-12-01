// Runs the repertoire gap finder from the command line against the Lichess masters database:
// popular opponent replies that the chapters (or any other chapter of the same colour) don't
// answer, weighted by how often a game reaches them.
//
//   node scripts/find-gaps.mjs black "^KID" [minShare]
//
// The players database (club level) needs a token: LICHESS_TOKEN=... and RATINGS=1200,1400,1600
// switch the source to it. Answers are cached in .gaps-cache.json.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { parsePgnFile, walkTree, fenKey, mergeLine, parseGame } from '../src/pgn.js';
import { findGaps } from '../src/gaps.js';

const [color, pattern = '.', minShare = '0.05'] = process.argv.slice(2);
const token = process.env.LICHESS_TOKEN || '';
const ratings = process.env.RATINGS || '1200,1400,1600';
const source = token ? 'lichess' : 'masters';
const CACHE = '.gaps-cache.json';
const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function lookup(fen) {
  const k = `${source}|${source === 'lichess' ? ratings : ''}|${fenKey(fen)}`;
  if (cache[k]) return cache[k];
  const u = new URL(`https://explorer.lichess.ovh/${source}`);
  u.searchParams.set('fen', fen); u.searchParams.set('moves', '20'); u.searchParams.set('topGames', '0');
  if (source === 'lichess') { u.searchParams.set('ratings', ratings); u.searchParams.set('speeds', 'blitz,rapid,classical'); u.searchParams.set('recentGames', '0'); }
  for (let i = 0; i < 5; i++) {
    const res = await fetch(u, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (res.status === 429) { process.stderr.write('rate limited, waiting 60s\n'); await sleep(61000); continue; }
    if (!res.ok) throw new Error(`explorer ${res.status}`);
    const b = await res.json();
    const total = b.white + b.draws + b.black;
    const CASTLE = { e1h1: 'e1g1', e1a1: 'e1c1', e8h8: 'e8g8', e8a8: 'e8c8' };
    cache[k] = { total, moves: b.moves.map((m) => { const n = m.white + m.draws + m.black; return { uci: /^O-O/.test(m.san) && CASTLE[m.uci] ? CASTLE[m.uci] : m.uci, san: m.san, total: n, share: total ? n / total : 0 }; }) };
    writeFileSync(CACHE, JSON.stringify(cache));
    await sleep(400);
    return cache[k];
  }
  throw new Error('explorer kept rate limiting');
}

const file = color === 'white' ? 'public/data/repertoire_white.pgn' : 'public/data/repertoire_black.pgn';
const chapters = parsePgnFile(readFileSync(file, 'utf8'));
// Everything in the repertoire counts as cover, wherever it is.
const all = parseGame('*').root;
for (const g of chapters) mergeLine(all, g.root);
const covered = new Map();
walkTree(all, (n) => { const k = fenKey(n.fen); if (!covered.has(k)) covered.set(k, new Set()); for (const c of n.children) covered.get(k).add(c.uci); });
const line = (n) => { const p = []; for (let x = n; x.parent; x = x.parent) p.unshift(`${x.ply % 2 ? `${Math.ceil(x.ply / 2)}.` : ''}${x.san}`); return p.join(' '); };

console.log(`Source: ${source}${source === 'lichess' ? ` (ratings ${ratings})` : ''}\n`);
for (const g of chapters.filter((c) => new RegExp(pattern).test(c.headers.Event))) {
  const { gaps, coverage, checked } = await findGaps(g.root, color, lookup, {
    minShare: Number(minShare), coveredElsewhere: (node, uci) => covered.get(fenKey(node.fen))?.has(uci),
  });
  console.log(`== ${g.headers.Event}: ${Math.round(coverage * 100)}% covered, ${checked} positions checked`);
  for (const x of gaps.slice(0, 8)) console.log(`   ${line(x.node)} → ${x.san}  (${Math.round(x.share * 100)}% of ${x.games} games here; reached in ${(x.reach * 100).toFixed(1)}% of games)`);
}
