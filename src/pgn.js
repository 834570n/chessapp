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
    children: [],
    ...extra,
  };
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
  const errors = [];
  for (const tok of tokens) {
    if (tok.t === 'comment') {
      if (cur) cur.comment = cur.comment ? `${cur.comment} ${tok.v}` : tok.v;
    } else if (tok.t === 'nag') {
      if (cur && cur !== root) cur.nags.push(tok.v);
    } else if (tok.t === '(') {
      stack.push({ cur, prev, broken });
      cur = prev;
      prev = cur ? cur.parent : null;
    } else if (tok.t === ')') {
      const st = stack.pop();
      if (st) ({ cur, prev, broken } = st);
    } else if (tok.t === 'move') {
      if (broken || !cur) continue;
      try {
        const ch = new Chess(cur.fen);
        const mv = ch.move(tok.v, { strict: false });
        const uci = mv.from + mv.to + (mv.promotion || '');
        let child = cur.children.find((c) => c.uci === uci);
        if (!child) {
          child = makeNode(cur, mv.san, uci, ch.fen());
          cur.children.push(child);
        }
        if (tok.suffix && SUFFIX_NAG[tok.suffix]) child.nags.push(SUFFIX_NAG[tok.suffix]);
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

const NAG_TEXT = { 1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!' };
export function nagText(nags) {
  return (nags || []).map((n) => NAG_TEXT[n] || '').join('');
}

function escComment(c) { return c.replace(/}/g, ')'); }

// Serialize a tree back to PGN (mainline = first child).
export function toPgn(headers, root) {
  const tagOrder = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'];
  const keys = [...tagOrder.filter((k) => k in headers), ...Object.keys(headers).filter((k) => !tagOrder.includes(k))];
  let out = keys.map((k) => `[${k} "${String(headers[k]).replace(/"/g, '\\"')}"]`).join('\n') + '\n\n';
  const parts = [];
  if (root.comment) parts.push(`{ ${escComment(root.comment)} }`);
  const moveStr = (node, forceNumber) => {
    const whiteMoved = node.parent ? new Chess(node.parent.fen).turn() === 'w' : true;
    const num = Number(node.parent.fen.split(' ')[5]);
    let s = '';
    if (whiteMoved) s = `${num}. `;
    else if (forceNumber) s = `${num}... `;
    s += node.san + nagText(node.nags);
    if (node.comment) s += ` { ${escComment(node.comment)} }`;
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
    walk(main, vars.length > 0 || !!main.comment);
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
