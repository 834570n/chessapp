// Lines someone brings along: pasted moves, a PGN file, or a Lichess study. They are read into a list to look
// over first ({name, side, root, …}), and only saved when the person says so.
//
// Each becomes a chapter of its own with an id that starts with "x-", so it never replaces a chapter of the app
// or one written here. Those ids also tell the lessons which lines to teach first (course.js, plans.js).
import { allChapters, allSrs, putChapter } from './db.js';
import { START_FEN, fenKey, mainline, parseGame, parseHeaders, pathTo, splitGames, toPgn, walkTree } from './pgn.js';
import { textHash } from './repertoire.js';
import { cardMoves, syncSrsFromChapters } from './srs.js';

export const isImported = (ch) => ch.id.startsWith('x-') && ch.kind === 'repertoire';
const LONG_GAME = 50; // half-moves: longer than any opening line here (31), so it is a whole game
const LARGEST = 4e6; // characters

// Pure. {study, chapter} of a link to a Lichess study, or null. Other addresses under /study/ are lists.
export function studyLink(text) {
  const m = /^(?:https?:\/\/)?(?:www\.)?lichess\.org\/study\/(?:embed\/)?([A-Za-z0-9]{8})(?:\/([A-Za-z0-9]{8}))?\/?(?:[?#]\S*)?$/.exec(text.trim());
  return m && { study: m[1], chapter: m[2] || null };
}
const isLink = (text) => /^(https?:\/\/|www\.|lichess\.org|chess\.com)\S*$/i.test(text.trim());

export async function fetchStudy({ study, chapter }, { fetchFn = fetch } = {}) {
  let res;
  try { res = await fetchFn(`https://lichess.org/api/study/${study}${chapter ? `/${chapter}` : ''}.pgn?clocks=false&orientation=true`); } catch (e) {
    throw new Error('Could not reach Lichess. Check your connection and try again.');
  }
  if (res.status === 429) throw new Error('Lichess is busy. Try again in a minute.');
  if ([401, 403, 404].includes(res.status)) throw new Error('Lichess does not share this study. If it is private, make it public, or export it there as PGN and choose the file here.');
  if (!res.ok) throw new Error(`Lichess did not answer as expected (${res.status}). Try again later.`);
  return res.text();
}

// Moves without headers: several lines under each other, each from move 1, are several games.
function splitMoves(text) {
  const out = [''];
  let depth = 0;
  for (const line of text.replace(/\r/g, '').split('\n')) {
    if (!depth && /^\s*1\.(?!\.)/.test(line) && /\S/.test(out.at(-1))) out.push('');
    out[out.length - 1] += `${line}\n`;
    for (const c of line) if ('{('.includes(c)) depth++; else if ('})'.includes(c)) depth = Math.max(0, depth - 1);
  }
  return out;
}

const known = (s) => s && !/^[?\s]*$/.test(s);
function nameOf(h, fallback) {
  if (known(h.ChapterName) && known(h.Event)) return h.Event;
  if (known(h.White) && known(h.Black)) return `${h.White} – ${h.Black}${/^\d{4}/.test(h.Date || '') ? ` (${h.Date.slice(0, 4)})` : ''}`;
  return known(h.Event) ? h.Event : fallback;
}

// Pure. A chapter's name without that of its study, unless that leaves only "Chapter 3".
export function shortName(name, study) {
  const rest = study && name.startsWith(`${study}: `) ? name.slice(study.length + 2) : '';
  return rest && !/^chapter \d+$/i.test(rest) ? rest : name;
}

// The side these moves are for, when the file does not say: whose opponent is given more choices, or else who
// has the last word.
function guessSide(root) {
  let more = 0;
  walkTree(root, (n) => { if (n.children.length > 1) more += (n.fen.split(' ')[1] === 'w' ? 1 : -1) * (n.children.length - 1); });
  if (more) return more > 0 ? 'black' : 'white';
  return mainline(root).at(-1).fen.split(' ')[1] === 'w' ? 'black' : 'white';
}

// Pure. Reads text into {items, skipped}: what can be learned, and how many games could not be read.
// An item is {name, named, side, sure, root, start, study, url, whole, stopped}: `named` when the file names it, `sure` when
// it says which side it is for, `whole` for a complete game, and `stopped` the first move that is not legal.
export function readLines(text, fallback = 'My lines') {
  if (text.length > LARGEST) throw new Error('That is too much at once. Import a smaller file.');
  const clean = text.replace(/^\uFEFF/, '');
  const games = /^\s*\[\w+\s+".*"\]\s*$/m.test(clean) ? splitGames(clean) : splitMoves(clean);
  const items = [];
  let skipped = 0;
  for (const g of games) {
    if (!/\S/.test(g)) continue;
    const headers = parseHeaders(g);
    if (headers.Variant && !/^(standard|from position)$/i.test(headers.Variant)) { skipped++; continue; }
    let game = null;
    try { game = parseGame(headers.FEN && headers.SetUp !== '1' ? `[SetUp "1"]\n${g.replace(/^\s*\[SetUp .*\]\s*$/m, '')}` : g); } catch (e) { /* a position that cannot be */ }
    if (!game?.root.children.length) { skipped++; continue; }
    const named = nameOf(headers, '');
    const side = /^(white|black)$/i.exec(headers.Orientation || '')?.[1].toLowerCase();
    items.push({
      name: (named || fallback).slice(0, 120), named: !!named, side: side || guessSide(game.root), sure: !!side, root: game.root, start: game.root.fen,
      study: known(headers.StudyName) ? headers.StudyName : '',
      url: /^https:\/\/lichess\.org\/study\/[\w/]+$/.test(headers.ChapterURL || '') ? headers.ChapterURL : '',
      whole: mainline(game.root).at(-1).ply > LONG_GAME, stopped: game.errors[0]?.split(' ')[0] || '',
    });
  }
  return { items, skipped };
}

// What someone typed or pasted: moves, or a link to fetch first.
export async function readPasted(text, opts) {
  if (!text.trim()) throw new Error('Paste some moves or a study link first.');
  const link = studyLink(text);
  if (!link && isLink(text)) throw new Error('Only links to a Lichess study can be read, such as lichess.org/study/… Or paste the moves themselves.');
  const found = readLines(link ? await fetchStudy(link, opts) : text);
  if (!found.items.length) throw new Error(link ? 'This study has no moves to learn.' : 'No chess moves found. They look like this: 1. e4 e5 2. Nf3');
  return found;
}

// Files often show a side's mistakes as variations. Those are not answers to learn, and a card takes every move
// in the file as right, so your own variations marked ? or ?? are left out.
function withoutMistakes(root, side) {
  walkTree(root, (n) => {
    if (n.fen.split(' ')[1] === side[0]) n.children = n.children.filter((c, i) => !i || !c.nags.some((x) => x === 2 || x === 4));
  });
  return root;
}

// Pure. The lines of a tree for one side: [{moves: [nodes], name}], each from the start to your last move on it.
// `name` is the move where it leaves the line before it, or '' for the main one.
export function treeLines(root, side) {
  const out = [];
  const done = new Set();
  walkTree(root, (n) => {
    if (n.children.length) return;
    const path = pathTo(n);
    while (path.length > 1 && path.at(-2).fen.split(' ')[1] !== side[0]) path.pop();
    const last = path.at(-1);
    if (path.length < 2 || done.has(last)) return;
    done.add(last);
    const split = path.findLast((x) => x.parent && x.parent.children[0] !== x);
    const f = split?.parent.fen.split(' ');
    out.push({ moves: path.slice(1), name: split ? `${f[5]}${f[1] === 'w' ? '.' : '...'}${split.san}` : '' });
  });
  return out;
}

// What importing an item would mean: {lines, replaces, differs}. `differs` counts the positions where you already
// play something else, which then has two right answers.
export function weigh(item, chapters, cards) {
  const replaces = item.named && chapters.some((c) => c.id === importId(item.side, item.name));
  const byKey = new Map(cards.filter((c) => c.color === item.side).map((c) => [c.key, c]));
  const other = new Set();
  walkTree(item.root, (n) => {
    const card = n.children.length && n.fen.split(' ')[1] === item.side[0] && byKey.get(fenKey(n.fen));
    if (card && !cardMoves(card).some((m) => m.uci === n.children[0].uci)) other.add(card.key);
  });
  return { lines: treeLines(item.root, item.side).length, replaces, differs: replaces ? 0 : other.size };
}

const tag = (text) => text.replace(/[\\"]/g, "'");
const importId = (side, name) => `x-${side}-${textHash(name)}`;

// Saves the items as chapters, after everything that is there. Returns {chapters, lines}.
export async function saveLines(items) {
  const all = await allChapters();
  const taken = new Set(all.map((c) => c.id));
  let order = Math.max(0, ...all.map((c) => c.order ?? 0)) + 1;
  const fresh = new Set();
  let lines = 0;
  for (const item of items) {
    // Only a name from the file says that this is the same thing again.
    let { name } = item;
    for (let n = 2; fresh.has(importId(item.side, name)) || (!item.named && taken.has(importId(item.side, name))); n++) name = `${item.name} ${n}`;
    const id = importId(item.side, name);
    fresh.add(id);
    const old = all.find((c) => c.id === id);
    const root = withoutMistakes(item.root, item.side);
    const headers = { Event: tag(name), Result: '*', Orientation: item.side, ...(item.study ? { StudyName: tag(item.study) } : {}), ...(item.url ? { ChapterURL: item.url } : {}), ...(item.start !== START_FEN ? { SetUp: '1', FEN: item.start } : {}) };
    lines += treeLines(root, item.side).length;
    await putChapter({ id, set: item.side, name, orientation: item.side, kind: 'repertoire', pgn: toPgn(headers, root), order: old ? old.order : order++, headers: { Event: name, Result: '*' }, updated: Date.now() });
  }
  await syncSrsFromChapters();
  return { chapters: items.length, lines };
}
