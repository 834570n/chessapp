// Repertoire gap finder: walks a chapter and asks the explorer, at every position where the
// opponent is to move, which replies are popular but missing from the chapter.
//
// Each gap is weighted by how often a game reaches it: the product of the opponent's move
// shares on the way there (your own moves count as certain). The end of a line is the end
// of the prep, so replies after your last move are not reported.
// `coveredElsewhere(node, uci)` lets other chapters of the same repertoire count as cover.
import { fenKey } from './pgn.js';

export async function findGaps(root, color, lookup, { minShare = 0.05, minGames = 20, maxPly = 30, onProgress, coveredElsewhere = () => false } = {}) {
  const mine = color === 'white' ? 'w' : 'b';
  const gaps = [];
  const seen = new Set();
  let leak = 0;
  let checked = 0;
  const queue = [{ node: root, reach: 1 }];
  while (queue.length) {
    const { node, reach } = queue.shift();
    if (!node.children.length) continue;
    const key = fenKey(node.fen);
    if (seen.has(key)) continue;
    seen.add(key);
    if (node.fen.split(' ')[1] === mine || node.ply >= maxPly) {
      for (const c of node.children) queue.push({ node: c, reach });
      continue;
    }
    if (onProgress) onProgress(checked, node);
    const data = await lookup(node.fen);
    checked++;
    const enough = data.total >= minGames;
    const shareOf = (uci) => {
      const m = data.moves.find((x) => x.uci === uci);
      return m ? m.share : 0;
    };
    for (const c of node.children) queue.push({ node: c, reach: enough ? reach * shareOf(c.uci) : reach / node.children.length });
    if (!enough) continue;
    for (const m of data.moves) {
      if (node.children.some((c) => c.uci === m.uci) || coveredElsewhere(node, m.uci)) continue;
      leak += reach * m.share;
      if (m.share >= minShare) gaps.push({ node, san: m.san, uci: m.uci, share: m.share, games: m.total, reach, importance: reach * m.share });
    }
  }
  gaps.sort((a, b) => b.importance - a.importance);
  return { gaps, coverage: 1 - leak, checked };
}
