// PGN <-> move tree. chess.js validates moves; this module handles variations,
// comments and NAGs (chess.js alone does not parse variations).
import { Chess } from 'chess.js';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// Position key: board, side, castling, en passant. Ignores move counters so
// transpositions map to the same key.
export function fenKey(fen) {
  return fen.split(' ').slice(0, 4).join(' ');
}

let nodeSeq = 0;
export function makeNode(parent, san, uci, fen, extra = {}) {
  return {
    id: ++nodeSeq,
    parent,
    san,
    uci,
    fen,
    ply: parent ? parent.ply + 1 : 0,
    comment: '',
    nags: [],
    shapes: [],
    children: [],
    ...extra,
  };
}

// Arrows ([%cal Ge2e4]) and highlighted squares ([%csl Rd5]) live inside comments,
// as Lichess and ChessBase write them. Other tags ([%clk], [%eval], …) are kept as they are.
const BRUSH = { G: 'green', R: 'red', Y: 'yellow', B: 'blue' };
const BRUSH_LETTER = { green: 'G', red: 'R', yellow: 'Y', blue: 'B' };

export function splitCommentTags(raw) {
  const shapes = [];
  const tags = [];
  const text = raw.replace(/\[%(\w+)\s+([^\]]*)\]/g, (all, tag, body) => {
    if (tag !== 'cal' && tag !== 'csl') tags.push(all.trim());
    else {
      for (const item of body.split(',').map((x) => x.trim())) {
        const m = /^([GRYB])([a-h][1-8])([a-h][1-8])?$/.exec(item);
        if (!m) continue;
        shapes.push(m[3] ? { orig: m[2], dest: m[3], brush: BRUSH[m[1]] } : { orig: m[2], brush: BRUSH[m[1]] });
      }
    }
    return ' ';
  }).replace(/\s+/g, ' ').trim();
  return { text, shapes, tags };
}

function shapeTags(shapes) {
  const letter = (s) => BRUSH_LETTER[s.brush] || 'G';
  const squares = (shapes || []).filter((s) => !s.dest).map((s) => `${letter(s)}${s.orig}`);
  const arrows = (shapes || []).filter((s) => s.dest).map((s) => `${letter(s)}${s.orig}${s.dest}`);
  return [squares.length ? `[%csl ${squares.join(',')}]` : '', arrows.length ? `[%cal ${arrows.join(',')}]` : ''].filter(Boolean).join(' ');
}

// One PGN comment holding a node's shapes and text, or '' if it has neither.
function commentPgn(node) {
  const body = [shapeTags(node.shapes), ...(node.tags || []), node.comment ? escComment(node.comment) : ''].filter(Boolean).join(' ');
  return body ? `{ ${body} }` : '';
}

// Split a multi-game PGN text into individual game strings.
export function splitGames(text) {
  const games = [];
  const lines = text.replace(/\r/g, '').split('\n');
  let cur = [];
  let inMoves = false;
  for (const line of lines) {
    const isTag = /^\s*\[\w+\s+".*"\]\s*$/.test(line);
    if (isTag && inMoves) {
      games.push(cur.join('\n'));
      cur = [];
      inMoves = false;
    }
    if (!isTag && line.trim()) inMoves = true;
    cur.push(line);
  }
  if (cur.join('').trim()) games.push(cur.join('\n'));
  return games.filter((g) => /\S/.test(g));
}

export function parseHeaders(text) {
  const headers = {};
  const re = /^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]/gm;
  let m;
  while ((m = re.exec(text))) headers[m[1]] = m[2].replace(/\\"/g, '"');
  return headers;
}

function tokenize(movetext) {
  const tokens = [];
  let i = 0;
  const s = movetext;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '{') {
      const j = s.indexOf('}', i);
      const end = j === -1 ? s.length : j;
      // Line breaks inside a comment are just wrapping; keep comments on one line.
      tokens.push({ t: 'comment', v: s.slice(i + 1, end).replace(/\s+/g, ' ').trim() });
      i = end + 1; continue;
    }
    if (c === ';') {
      const j = s.indexOf('\n', i);
      const end = j === -1 ? s.length : j;
      tokens.push({ t: 'comment', v: s.slice(i + 1, end).trim() });
      i = end; continue;
    }
    if (c === '(') { tokens.push({ t: '(' }); i++; continue; }
    if (c === ')') { tokens.push({ t: ')' }); i++; continue; }
    if (c === '$') {
      const m = /^\$(\d+)/.exec(s.slice(i));
      if (m) { tokens.push({ t: 'nag', v: Number(m[1]) }); i += m[0].length; continue; }
    }
    const m = /^[^\s{}();]+/.exec(s.slice(i));
    if (!m) { i++; continue; }
    const word = m[0];
    i += word.length;
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(word)) { tokens.push({ t: 'result', v: word }); continue; }
    let w = word.replace(/^\d+\.(\.\.)?/, ''); // strip move numbers like 12. or 12...
    if (!w || /^\.+$/.test(w)) continue;
    const suffix = /([!?]+)$/.exec(w);
    if (suffix) w = w.slice(0, -suffix[1].length);
    if (!w) continue;
    tokens.push({ t: 'move', v: w, suffix: suffix ? suffix[1] : '' });
  }
  return tokens;
}

const SUFFIX_NAG = { '!': 1, '?': 2, '!!': 3, '??': 4, '!?': 5, '?!': 6 };

// Parse one game PGN into { headers, root }. Bad moves stop that branch, not the import.
// The moves worked out so far, by position. Chapters share their first moves and are read more than
// once while the app starts, and working out a move is the slow part of reading one.
const played = new Map();
const MAX_PLAYED = 40000;
function playMove(fen, san) {
  const key = `${fen}|${san}`;
  let m = played.get(key);
  if (!m) {
    const ch = new Chess(fen);
    const mv = ch.move(san, { strict: false }); // throws on an illegal move
    m = { san: mv.san, uci: mv.from + mv.to + (mv.promotion || ''), fen: ch.fen() };
    if (played.size >= MAX_PLAYED) played.clear();
    played.set(key, m);
  }
  return m;
}

export function parseGame(text) {
  const headers = parseHeaders(text);
  const movetext = text.replace(/^\s*\[.*\]\s*$/gm, '');
  const startFen = headers.SetUp === '1' && headers.FEN ? headers.FEN : START_FEN;
  const root = makeNode(null, null, null, startFen);
  const tokens = tokenize(movetext);
  const stack = [];
  let cur = root;      // node after last move
  let prev = null;     // node before last move (for variation starts)
  let broken = false;
  let atVarStart = false; // just after '(' with no move yet: a comment here introduces the variation
  let preComment = '';
  const errors = [];
  for (const tok of tokens) {
    if (tok.t === 'comment') {
      if (atVarStart) {
        preComment = preComment ? `${preComment} ${tok.v}` : tok.v;
      } else if (cur) {
        const { text, shapes, tags } = splitCommentTags(tok.v);
        if (text) cur.comment = cur.comment ? `${cur.comment} ${text}` : text;
        cur.shapes.push(...shapes);
        if (tags.length) cur.tags = [...(cur.tags || []), ...tags];
      }
    } else if (tok.t === 'nag') {
      if (cur && cur !== root) cur.nags.push(tok.v);
    } else if (tok.t === '(') {
      stack.push({ cur, prev, broken });
      cur = prev;
      prev = cur ? cur.parent : null;
      atVarStart = true;
      preComment = '';
    } else if (tok.t === ')') {
      const st = stack.pop();
      if (st) ({ cur, prev, broken } = st);
      atVarStart = false;
    } else if (tok.t === 'move') {
      if (broken || !cur) continue;
      try {
        const { san, uci, fen } = playMove(cur.fen, tok.v);
        let child = cur.children.find((c) => c.uci === uci);
        if (!child) {
          child = makeNode(cur, san, uci, fen);
          cur.children.push(child);
        }
        if (tok.suffix && SUFFIX_NAG[tok.suffix]) child.nags.push(SUFFIX_NAG[tok.suffix]);
        if (atVarStart && preComment) child.preComment = splitCommentTags(preComment).text;
        atVarStart = false;
        preComment = '';
        prev = cur;
        cur = child;
      } catch (e) {
        errors.push(`${tok.v} at ply ${cur.ply + 1}`);
        broken = true;
      }
    }
  }
  return { headers, root, errors };
}

export function parsePgnFile(text) {
  return splitGames(text).map(parseGame);
}

// Move marks (one per move) and position judgements (one per position).
export const MOVE_NAGS = [1, 2, 3, 4, 5, 6];
export const POSITION_NAGS = [10, 13, 14, 15, 16, 17, 18, 19];
const NAG_TEXT = {
  1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!',
  10: '=', 13: '∞', 14: '+=', 15: '=+', 16: '±', 17: '∓', 18: '+−', 19: '−+',
};
// Display form: "e4!" or "e4! ±".
export function nagText(nags) {
  const marks = (nags || []).filter((n) => MOVE_NAGS.includes(n)).map((n) => NAG_TEXT[n]).join('');
  const judgements = (nags || []).filter((n) => !MOVE_NAGS.includes(n)).map((n) => NAG_TEXT[n] || '').join(' ');
  return marks + (judgements ? ` ${judgements}` : '');
}
export function nagSymbol(n) { return NAG_TEXT[n] || `$${n}`; }

// PGN form: move marks as suffixes (e4!), everything else as $n after the move.
function nagPgn(nags) {
  const marks = (nags || []).filter((n) => MOVE_NAGS.includes(n)).map((n) => NAG_TEXT[n]).join('');
  const rest = (nags || []).filter((n) => !MOVE_NAGS.includes(n)).map((n) => ` $${n}`).join('');
  return marks + rest;
}

// Toggle a NAG; a move keeps at most one move mark and one position judgement.
export function toggleNag(node, nag) {
  const group = MOVE_NAGS.includes(nag) ? MOVE_NAGS : POSITION_NAGS;
  const had = node.nags.includes(nag);
  node.nags = node.nags.filter((n) => !group.includes(n));
  if (!had) node.nags.push(nag);
  return node;
}

// ---- Tree editing --------------------------------------------------------------------

// Remove a move and everything after it. Returns the parent, or null for the start position.
export function deleteNode(node) {
  if (!node.parent) return null;
  node.parent.children = node.parent.children.filter((c) => c !== node);
  return node.parent;
}

// Move a variation one place up among its siblings (index 0 is the main move).
export function promoteVariation(node) {
  if (!node.parent) return false;
  const sibs = node.parent.children;
  const i = sibs.indexOf(node);
  if (i <= 0) return false;
  [sibs[i - 1], sibs[i]] = [sibs[i], sibs[i - 1]];
  return true;
}

// Make the line through `node` the main line, all the way back to the start.
export function makeMainline(node) {
  for (let n = node; n.parent; n = n.parent) {
    const sibs = n.parent.children;
    sibs.splice(sibs.indexOf(n), 1);
    sibs.unshift(n);
  }
}

export function findByFen(root, fen) {
  const k = fenKey(fen);
  let hit = null;
  walkTree(root, (n) => { if (!hit && fenKey(n.fen) === k) hit = n; });
  return hit;
}

// Merge the moves of another tree (e.g. a free-board line) into `root`, starting where the
// other tree's start position occurs. New moves are marked `added`. Returns the node at the
// end of the merged main line, or null if the start position isn't in `root`.
export function mergeLine(root, lineRoot) {
  const start = findByFen(root, lineRoot.fen);
  if (!start) return null;
  const merge = (target, src) => {
    for (const c of src.children) {
      let t = target.children.find((x) => x.uci === c.uci);
      if (!t) {
        t = makeNode(target, c.san, c.uci, c.fen, { added: true, comment: c.comment, preComment: c.preComment, nags: [...c.nags], shapes: c.shapes ? [...c.shapes] : [], tags: c.tags });
        target.children.push(t);
      }
      merge(t, c);
    }
  };
  merge(start, lineRoot);
  let end = start;
  for (let src = lineRoot; src.children.length; src = src.children[0]) end = end.children.find((x) => x.uci === src.children[0].uci);
  return end;
}

function escComment(c) { return c.replace(/}/g, ')'); }

// Serialize a tree back to PGN (mainline = first child).
export function toPgn(headers, root) {
  const tagOrder = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'];
  const keys = [...tagOrder.filter((k) => k in headers), ...Object.keys(headers).filter((k) => !tagOrder.includes(k))];
  let out = keys.map((k) => `[${k} "${String(headers[k]).replace(/"/g, '\\"')}"]`).join('\n') + '\n\n';
  const parts = [];
  if (commentPgn(root)) parts.push(commentPgn(root));
  const moveStr = (node, forceNumber) => {
    const whiteMoved = node.parent ? new Chess(node.parent.fen).turn() === 'w' : true;
    const num = Number(node.parent.fen.split(' ')[5]);
    let s = node.preComment ? `{ ${escComment(node.preComment)} } ` : '';
    if (whiteMoved) s += `${num}. `;
    else if (forceNumber || node.preComment) s += `${num}... `;
    s += node.san + nagPgn(node.nags);
    if (commentPgn(node)) s += ` ${commentPgn(node)}`;
    return s;
  };
  const walk = (node, forceNumber) => {
    if (!node.children.length) return;
    const [main, ...vars] = node.children;
    parts.push(moveStr(main, forceNumber));
    for (const v of vars) {
      parts.push('(');
      parts.push(moveStr(v, true));
      walk(v, false);
      parts.push(')');
    }
    walk(main, vars.length > 0 || !!commentPgn(main));
  };
  walk(root, true);
  parts.push(headers.Result || '*');
  // Join with no space inside variation brackets (only the bracket tokens themselves,
  // never text inside comments), then wrap lines at ~80 chars.
  let text = '';
  for (const p of parts) text = !text ? p : text.endsWith('(') || p === ')' ? text + p : `${text} ${p}`;
  let line = '';
  const lines = [];
  for (const p of text.split(' ')) {
    if ((line + ' ' + p).length > 80) { lines.push(line); line = p; } else line = line ? `${line} ${p}` : p;
  }
  if (line) lines.push(line);
  return out + lines.join('\n') + '\n';
}

export function mainline(root) {
  const nodes = [root];
  let n = root;
  while (n.children.length) { n = n.children[0]; nodes.push(n); }
  return nodes;
}

export function walkTree(root, fn) {
  const stack = [root];
  while (stack.length) {
    const n = stack.pop();
    fn(n);
    for (let i = n.children.length - 1; i >= 0; i--) stack.push(n.children[i]);
  }
}

export function pathTo(node) {
  const p = [];
  for (let n = node; n; n = n.parent) p.unshift(n);
  return p;
}

// Build a tree from a flat move list (e.g. a Chess.com game).
export function treeFromMoves(sans, startFen = START_FEN) {
  const root = makeNode(null, null, null, startFen);
  let cur = root;
  const ch = new Chess(startFen);
  for (const san of sans) {
    const mv = ch.move(san);
    const child = makeNode(cur, mv.san, mv.from + mv.to + (mv.promotion || ''), ch.fen());
    cur.children.push(child);
    cur = child;
  }
  return root;
}
