// What you were in the middle of: a new line or a lesson of the fundamentals course. A phone closes an app in
// the background when it likes, and the Back button leaves in the middle too; either way you go on from the move
// you were at. Kept on this device. (A game against the computer has its own place: 'practiceGame'.)
// A review needs none of this: each answer is saved at once, and what is left is still due.
import { getSetting, setSetting } from './db.js';

const WEEK = 7 * 864e5; // after that the first half of a line is forgotten, so it starts again

// Pure. Whether a saved place still fits the line: its moves may have been changed since.
export const fits = (saved, line, now = Date.now()) => !!saved && !!line && saved.id === line.id && saved.sans === line.sans.join(' ') && now - saved.time < WEEK;

// {id, sans, time, fresh, at, run}: `at` is the position on the board, `run` what LineRun.save() gives.
export const saveLine = (line, { at, run, fresh }) => setSetting('unfinishedLine', { id: line.id, sans: line.sans.join(' '), time: Date.now(), fresh, at, run });
export const clearLine = () => setSetting('unfinishedLine', null);

// The place saved in this line, or null.
export async function placeIn(line) {
  const saved = await getSetting('unfinishedLine', null);
  return fits(saved, line) ? saved : null;
}

// Pure. The line of `lines` (loadLines) that a saved place belongs to, or null.
export const findLine = (saved, lines) => (saved && [...lines.values()].flat().find((l) => fits(saved, l))) || null;
export const unfinishedLine = async (lines) => findLine(await getSetting('unfinishedLine', null), lines);

// {id, step} of the fundamentals lesson you are in.
export const saveLesson = (lesson, step) => setSetting('unfinishedLesson', step ? { id: lesson.id, step } : null);
export async function lessonStep(lesson) {
  const saved = await getSetting('unfinishedLesson', null);
  return lesson && saved?.id === lesson.id && saved.step < lesson.steps.length ? saved.step : 0;
}
