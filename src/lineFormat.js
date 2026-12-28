// How the lines of the lessons are ordered and packed into public/data/course.json, shared by
// the script that builds the file (scripts/build-course.mjs) and the app that reads it.
import { fenKey } from './pgn.js';
import { textHash } from './repertoire.js';

// The groups of lines in the order they are taught.
export const GROUPS = [
  'Start here', 'The trap', 'If Black avoids it', 'Early attacks and tricks', 'Punish early mistakes', 'Tricks', 'Main lines', 'Tricks and other systems',
  'When White does something else', 'Next steps', 'Tricks and mistakes', 'Traps and warnings', 'Sidelines', 'More answers',
];

// A position in the file: short, because it is stored for every move of every line.
export const positionId = (fen) => textHash(fenKey(fen));

// Drawings: "Gc4f7" is a green arrow and "Yf7" a yellow square.
const LETTER = { green: 'G', red: 'R', blue: 'B', yellow: 'Y' };
const BRUSH = Object.fromEntries(Object.entries(LETTER).map(([k, v]) => [v, k]));
export const packShapes = (shapes) => shapes.map((s) => `${LETTER[s.brush]}${s.orig}${s.dest || ''}`).join(',');
export const unpackShapes = (text) => text.split(',').filter(Boolean).map((t) => ({ brush: BRUSH[t[0]], orig: t.slice(1, 3), ...(t.length > 3 ? { dest: t.slice(3) } : {}) }));
