// Fingerprints the bundled chapters (as the app stores them), so an upgrade can tell which
// chapters the player edited and keep those.
//
//   node scripts/bundle-manifest.mjs                    writes public/data/bundle.json (the current bundle)
//   node scripts/bundle-manifest.mjs --archive 2 <rev>  writes public/data/bundle-v2.json from the
//                                                       bundled files as they were at git <rev>
//
// Run the first after every change to a bundled file (a test checks it); before bumping
// BUNDLE_VERSION, archive the outgoing version with the second.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { BUNDLES, BUNDLE_VERSION, bundleEntries, textHash } from '../src/repertoire.js';

const [flag, version, rev] = process.argv.slice(2);
const read = (file) => {
  if (flag !== '--archive') return readFileSync(`public/${file}`, 'utf8');
  try { return execFileSync('git', ['show', `${rev}:public/${file}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; }
};
const chapters = {};
for (const b of BUNDLES) {
  const text = read(b.file);
  if (text === null) continue; // the file was not bundled at that revision
  for (const e of bundleEntries(text, b.set)) chapters[e.id] = textHash(e.pgn);
}
const out = flag === '--archive' ? `public/data/bundle-v${version}.json` : 'public/data/bundle.json';
writeFileSync(out, `${JSON.stringify(flag === '--archive' ? chapters : { version: BUNDLE_VERSION, chapters }, null, 1)}\n`);
console.log(`${Object.keys(chapters).length} chapters fingerprinted into ${out}`);
