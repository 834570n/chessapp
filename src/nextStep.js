// What is left of today's training, so that one step can lead straight to the next.
import { getSetting } from './db.js';
import { loadToday } from './course.js';
import { nextLesson } from './lessons.js';
import { daySteps } from './plan.js';
import { dayKey, reviewsToday } from './srs.js';

export const STEP_NAMES = { reviews: 'Reviews', line: 'New line', lesson: 'Fundamentals', puzzles: 'Puzzles', vision: 'Visualization' };

// The first step of today that is not done: {id, name}, or null once the day is complete. Today
// starts it when it is opened with {go: id}.
export async function nextStep() {
  const plan = await loadToday();
  const lessonsDone = await getSetting('lessonsDone', {});
  const steps = daySteps({ plan, size: plan.size, log: plan.log, reviewed: reviewsToday(await getSetting('reviewLog', {})), lesson: nextLesson(lessonsDone), lessonsDone });
  const step = steps.find((s) => !s.done);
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
