// Writes the fingerprints of the current bundled chapters (as the app stores them) to
// public/data/bundle-v<version>.json, so a later bundle can replace untouched chapters and
// keep edited ones.  Usage: node scripts/bundle-manifest.mjs <version>
import { readFileSync, writeFileSync } from 'node:fs';
import { splitGames, parseHeaders } from '../src/pgn.js';
import { textHash } from '../src/repertoire.js';

const version = process.argv[2];
const BUNDLES = [['repertoire_white', 'white'], ['repertoire_black', 'black'], ['plans', 'plans']];
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const out = {};
for (const [file, set] of BUNDLES) {
  for (const g of splitGames(readFileSync(`public/data/${file}.pgn`, 'utf8'))) {
    const h = parseHeaders(g);
    out[`b-${set}-${slug(h.Event)}`] = textHash(g.trim() + '\n');
  }
}
writeFileSync(`public/data/bundle-v${version}.json`, JSON.stringify(out, null, 1) + '\n');
console.log(`${Object.keys(out).length} chapters fingerprinted`);
