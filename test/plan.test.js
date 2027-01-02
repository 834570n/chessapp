import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { GROUPS } from '../src/lineFormat.js';
import { PATH, WHOLE_COURSE, loadPath } from '../src/path.js';
import { activeDays, currentStage, daySteps, gameStep, logPlan, mergeLogs, planLine, progressOf, sizeOf, stageLines, weekStart } from '../src/plan.js';
import { PLANS, planFor } from '../src/plans.js';
import { OWN_GROUP, buildLines, loadToday, todayPlan } from '../src/course.js';
import { daySoFar } from '../src/nextStep.js';
import { importPgnText } from '../src/repertoire.js';
import { dayKey, syncSrsFromChapters } from '../src/srs.js';
import { allSrs, putSrs, setSetting, getSetting } from '../src/db.js';

const { stages: STAGES } = PLANS['italian-kid'];
const DAY = 864e5;
const NOW = new Date(2026, 11, 30, 12).getTime(); // a Wednesday
const course = JSON.parse(readFileSync('public/data/course.json', 'utf8'));
const size = sizeOf('normal');

async function setup() {
  for (const set of ['white', 'black']) await importPgnText(readFileSync(`public/data/repertoire_${set}.pgn`, 'utf8'), set, { prefix: 'b' });
  await syncSrsFromChapters();
  const path = await loadPath();
  return { ...path, lines: buildLines({ course, units: path.units, cards: await allSrs() }) };
}
const learn = (line) => { for (const o of line.own) o.card = { ...(o.card || { key: o.key }), seen: true }; };

describe('the stages', () => {
  it('name real openings and groups, and cover every line of the whole course once', async () => {
    const { lines } = await setup();
    for (const s of STAGES) for (const step of s.steps) {
      expect(PATH.some((u) => u.id === step.unit), step.unit).toBe(true);
      for (const g of step.groups || []) expect([...GROUPS, OWN_GROUP], g).toContain(g);
    }
    const all = [...lines].flatMap(([id, list]) => (WHOLE_COURSE.includes(id) ? list : []));
    const placed = stageLines(lines, STAGES).flatMap((s) => s.lines);
    expect(placed.length).toBe(all.length);
    expect(new Set(placed).size).toBe(all.length);
    for (const s of stageLines(lines, STAGES)) expect(s.lines.length, s.stage.name).toBeGreaterThan(5);
  });

  it('teach the first answers of every opening before the depths of one', async () => {
    const { lines } = await setup();
    const order = stageLines(lines, STAGES).slice(0, 5).flatMap((s) => s.lines);
    for (const [id, list] of lines) if (WHOLE_COURSE.includes(id)) for (const l of list.filter((x) => x.group === 'Start here')) expect(order, `${id}: ${l.name}`).toContain(l);
    expect(order.some((l) => l.group === 'Next steps' && !['italian', 'italianblack'].includes(l.unit))).toBe(false);
  });

  it('begin with the main line of an opening, whichever openings someone picks', async () => {
    const { lines } = await setup();
    for (const u of PATH.filter((x) => x.first)) expect(lines.get(u.id).map((l) => l.id), u.id).toContain(u.first);
    const main = 'italian:the-pianissimo-4-bc5';
    expect(planLine(lines, {}, STAGES).id).toBe(main);
    expect(planLine(lines, {}, planFor(['italian'])).id).toBe(main);
    expect(planLine(lines, {}, planFor(['carokann'])).name).toMatch(/^The main line/);
  });

  it('come in the order Easton asked for: fundamentals, common Italian lines, trap lines', async () => {
    const { lines } = await setup();
    const [basics, common, traps] = stageLines(lines, STAGES);
    const trap = (l) => ['friedliver', 'evans', 'dubov'].some((g) => l.guide === g || l.section === g);
    expect([basics, common, traps].map((s) => s.stage.id)).toEqual(['basics', 'italian', 'traps']);
    expect([...basics.lines, ...common.lines].filter((l) => l.unit === 'italian' && trap(l))).toEqual([]);
    expect(common.lines.every((l) => ['italian', 'italianblack'].includes(l.unit))).toBe(true);
    expect(traps.lines.every(trap)).toBe(true);
    for (const guide of ['friedliver', 'evans', 'dubov']) expect(traps.lines.filter((l) => l.guide === guide).length, guide).toBeGreaterThan(3);
    for (const guide of ['friedliver', 'dubov']) expect(traps.lines.some((l) => l.guide === guide && l.group === 'If Black avoids it'), guide).toBe(true);
    // One answer to each thing you meet often, before any depth.
    for (const unit of ['kid', 'london', 'blackopen', 'sicilian', 'french', 'carokann', 'scandinavian']) expect(basics.lines.filter((l) => l.unit === unit).length, unit).toBe(1);
    expect(basics.lines.length).toBeLessThan(21);
  });

  it('go on with the next opening, passing over a paused one', async () => {
    const { lines } = await setup();
    const first = stageLines(lines, STAGES)[0];
    expect(planLine(lines, {}, STAGES)).toBe(first.lines[0]);
    expect(planLine(lines, { italian: { paused: true } }, STAGES).unit).toBe('italianblack');
    first.lines.forEach(learn);
    expect(currentStage(stageLines(lines, STAGES)).stage.id).toBe('italian');
  });
});

describe('today', () => {
  const due = async (n, extra = {}) => { for (const c of (await allSrs()).slice(0, n)) await putSrs({ ...c, seen: true, reps: 2, interval: 4, due: NOW - 1000, lastReview: NOW - 4 * DAY, ...extra }); };
  const today = async () => { const p = await setup(); return p; };

  it('holds new lines back while more is due than one session holds', async () => {
    await today();
    await due(size.reviews);
    let path = await loadPath();
    path = { ...path, lines: buildLines({ course, units: path.units, cards: await allSrs() }) };
    expect(todayPlan({ ...path, training: { stages: STAGES } }, { now: NOW, limit: size.reviews })).toMatchObject({ held: false, due: size.reviews });
    expect(todayPlan({ ...path, training: { stages: STAGES } }, { now: NOW, limit: size.reviews }).line).toBeTruthy();
    expect(todayPlan({ ...path, training: { stages: STAGES } }, { now: NOW, limit: size.reviews - 1 })).toMatchObject({ held: true, line: null });
    expect(todayPlan({ ...path, training: { stages: STAGES } }, { now: NOW, limit: size.reviews, learned: 1 }).line).toBe(null);
  });

  it('is done after the reviews and one line, also if a move missed today is due again', () => {
    const card = (lastReview) => ({ reviews: [{ due: [{ lastReview }] }], line: null });
    const openings = (plan, extra = {}) => daySteps({ plan, size, now: NOW, ...extra })[0].done;
    const line = (plan, log) => daySteps({ plan, size, now: NOW, log }).find((s) => s.id === 'line');
    expect(openings({ reviews: [], line: null })).toBe(true);
    expect(line({ reviews: [], line: null })).toBe(undefined); // held back, or none left
    expect(line({ reviews: [], line: {} }).done).toBe(false);
    expect(line({ reviews: [], line: null }, { [dayKey(NOW)]: { lines: 1 } }).done).toBe(true);
    expect(openings(card(NOW - DAY))).toBe(false);
    expect(openings(card(NOW - 60000))).toBe(true);
    // Too much due for one day: enough of it done is enough.
    const log = { [dayKey(NOW)]: { held: 1 } };
    expect(openings(card(NOW - DAY), { log, reviewed: size.reviews - 1 })).toBe(false);
    expect(openings(card(NOW - DAY), { log, reviewed: size.reviews })).toBe(true);
  });

  it('keeps finished reviews done when more moves fall due later in the day', async () => {
    const reviews = async (due) => (await daySoFar({ reviews: due ? [{ due: [{ lastReview: Date.now() - 2 * DAY }] }] : [], line: null, size, log: await getSetting('planLog', {}) }))[0].done;
    // Nothing due and nothing done yet: moves that fall due later still get their turn.
    expect(await reviews(false)).toBe(true);
    expect(await reviews(true)).toBe(false);
    await setSetting('reviewLog', { [dayKey(Date.now())]: 5 });
    expect(await reviews(true)).toBe(false); // begun, not finished
    expect(await reviews(false)).toBe(true);
    expect(await reviews(true)).toBe(true);
    expect((await getSetting('planLog'))[dayKey(Date.now())]).toEqual({ reviewed: 1 });
    // Tomorrow starts afresh.
    expect(daySteps({ plan: { reviews: [{ due: [{ lastReview: 0 }] }], line: null }, size, log: await getSetting('planLog'), now: Date.now() + DAY })[0].done).toBe(false);
  });

  it('has a fundamentals lesson until the course is finished', () => {
    const plan = { reviews: [], line: null };
    const ids = (extra) => daySteps({ plan, size, now: NOW, ...extra }).map((s) => `${s.id}${s.done ? ' done' : ''}`);
    expect(ids({ lesson: { id: 'x' } })).toEqual(['reviews done', 'lesson', 'puzzles']);
    expect(ids({ lesson: { id: 'x' }, lessonsDone: { a: NOW - 1000 } })).toEqual(['reviews done', 'lesson done', 'puzzles']);
    expect(ids({ lesson: null, lessonsDone: { a: NOW - 3 * DAY }, log: { [dayKey(NOW)]: { puzzles: size.puzzles } } })).toEqual(['reviews done', 'puzzles done']);
  });

  it('is put together from the database', async () => {
    await setup();
    globalThis.fetch = async () => ({ ok: true, json: async () => course });
    const first = await loadToday();
    expect(first).toMatchObject({ due: 0, held: false, size });
    expect(first.line.unit).toBe('italian');
    await logPlan('lines');
    expect((await loadToday()).line).toBe(null);
    await setSetting('planSize', 'short');
    expect((await loadToday()).size.id).toBe('short');
    expect((await getSetting('planLog'))[dayKey(Date.now())]).toEqual({ lines: 1 });
  });
});

describe('the games of the week', () => {
  const game = (id, days, extra = {}) => ({ id, endTime: NOW - days * DAY, ...extra });
  const reviewed = { analysis: { version: 2, flags: [] } };
  const step = (games, mistakes = 0, log = {}) => gameStep({ games, mistakes, size, log, now: NOW });

  it('starts on Monday', () => {
    expect(new Date(weekStart(NOW)).getDay()).toBe(1);
    expect(weekStart(weekStart(NOW))).toBe(weekStart(NOW));
    expect(new Date(weekStart(new Date(2027, 0, 3, 23).getTime())).getDate()).toBe(28); // Sunday
  });

  it('is to play, then review, then practise the mistakes', () => {
    expect(step([])).toMatchObject({ kind: 'play', played: 0, target: 3 });
    expect(step([game('a', 1), game('b', 0)])).toMatchObject({ kind: 'review', game: { id: 'b' }, played: 2 });
    expect(step([game('a', 1, reviewed)], 3)).toMatchObject({ kind: 'mistakes' });
    expect(step([game('a', 1, reviewed)], 3, { [dayKey(NOW)]: { mistakes: 1 } })).toMatchObject({ kind: 'play' });
    expect(step([game('a', 0, reviewed), game('b', 1, reviewed), game('c', 1, reviewed)])).toMatchObject({ kind: 'done' });
  });

  it('counts slow games only, and reviews correspondence games once they are over', () => {
    const daily = (id, days, extra) => game(id, days, { timeClass: 'daily', ...extra });
    const slow = [1, 1, 0].map((d, i) => game(`s${i}`, d, { timeClass: 'rapid', ...reviewed }));
    expect(step([game('b', 0, { timeClass: 'blitz' }), daily('d', 1, reviewed)])).toMatchObject({ kind: 'play', played: 0 });
    expect(step([...slow, daily('d', 1)])).toMatchObject({ kind: 'review', played: 3, game: { id: 'd' } });
    expect(step([daily('d', 0), game('s', 1, { timeClass: 'rapid' })])).toMatchObject({ game: { id: 's' } });
    expect(step([...slow, daily('d', 1, reviewed)])).toMatchObject({ kind: 'done' });
  });

  it('does not ask for every game of someone who plays a lot', () => {
    const many = Array.from({ length: 9 }, (_, i) => game(`g${i}`, 1, i < 3 ? reviewed : {}));
    expect(step(many)).toMatchObject({ kind: 'done', played: 9 });
  });
});

describe('whether it works', () => {
  it('compares your latest games with the ones before', () => {
    const games = Array.from({ length: 40 }, (_, i) => ({ endTime: NOW - i * DAY, deviation: { type: i < 20 ? (i % 4 ? 'opponent' : 'me') : (i % 2 ? 'opponent' : 'me'), entered: true }, analysis: { version: 2, flags: i < 10 ? [{ severity: 'blunder' }] : [{ severity: 'blunder' }, { severity: 'blunder' }, { severity: 'mistake' }] } }));
    const p = progressOf([...games, { source: 'practice', endTime: NOW, deviation: { type: 'me' } }]);
    expect(p.opening).toEqual({ now: 0.75, before: 0.5, games: 20 });
    expect(p.blunders).toEqual({ now: 1, before: 2, games: 10 });
  });
  it('says nothing after a few games', () => {
    expect(progressOf([{ endTime: 1, deviation: { type: 'me' } }]).opening.now).toBe(null);
  });
});

it('the logs of two devices are joined day by day', () => {
  expect(mergeLogs({ a: { lines: 1, puzzles: 8 }, b: { lines: 1 } }, { a: { puzzles: 5, mistakes: 2 } })).toEqual({ a: { lines: 1, puzzles: 8, mistakes: 2 }, b: { lines: 1 } });
  expect(activeDays({ a: 3 }, { a: { puzzles: 2 }, b: { puzzles: 1 } })).toEqual({ a: 5, b: 1 });
});
