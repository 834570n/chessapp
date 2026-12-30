// What is left of today's training, so that one step can lead straight to the next.
import { getSetting } from './db.js';
import { loadToday } from './course.js';
import { nextLesson } from './lessons.js';
import { daySteps, logPlan } from './plan.js';
import { dayKey, reviewsToday } from './srs.js';

export const STEP_NAMES = { reviews: 'Reviews', line: 'New line', lesson: 'Fundamentals', puzzles: 'Puzzles', vision: 'Visualization' };

// Today's steps, as daySteps gives them. `plan` is what loadToday gives. Moves fall due at any hour, so finished
// reviews are written down: what falls due later in the day waits for tomorrow and does not undo them. A morning
// with nothing due is not written down until you have trained, so moves due that afternoon still get their turn.
export async function daySoFar(plan) {
  const [lessonsDone, reviewLog] = [await getSetting('lessonsDone', {}), await getSetting('reviewLog', {})];
  const reviewed = reviewsToday(reviewLog);
  const steps = daySteps({ plan, size: plan.size, log: plan.log, reviewed, lesson: nextLesson(lessonsDone), lessonsDone });
  const saved = plan.log[dayKey(Date.now())]?.reviewed;
  if (!saved && steps.find((s) => s.id === 'reviews').done && (reviewed || steps.every((s) => s.done))) await logPlan('reviewed');
  return steps;
}

// The first step of today that is not done: {id, name}, or null once the day is complete. Today
// starts it when it is opened with {go: id}.
export async function nextStep() {
  const step = (await daySoFar(await loadToday())).find((s) => !s.done);
  return step ? { id: step.id, name: STEP_NAMES[step.id] } : null;
}

// The day is complete: true once a day, for the moment worth celebrating.
export function firstTimeToday(now = Date.now()) {
  try {
    if (localStorage.getItem('dayDone') === dayKey(now)) return false;
    localStorage.setItem('dayDone', dayKey(now));
  } catch (e) { return false; }
  return true;
}
