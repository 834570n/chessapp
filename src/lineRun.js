// The order of a line lesson. New moves are taught a handful at a time, each handful is played
// back from memory, and then the whole line is, from the first move. What you miss comes back at
// the end, until you play it.
const HANDFUL = 6; // new moves of yours before you play them back
const WARM_UP = 2; // moves you know that you play yourself before the new ones start

// own: your moves on the line in order, [{ply, seen}]. Returns stages {kind, start, moves}, where
// `start` is the position the board is set to (a ply, 0 being the start) and `moves` are
// {ply, how}: 'auto' is played out for you, 'learn' is explained and then played by you, and
// 'warm', 'recall' and 'review' you find yourself.
export function learnStages(own) {
  const first = own.findIndex((o) => !o.seen);
  if (first < 0) return [recall(own)];
  const count = own.length - first;
  const parts = Math.ceil(count / HANDFUL);
  const stages = [];
  let from = 0;
  for (let p = 0; p < parts; p++) {
    const a = first + Math.round((p * count) / parts);
    const b = first + Math.round(((p + 1) * count) / parts);
    const how = new Map(own.slice(0, b).map((o, i) => [o.ply, i >= a ? 'learn' : i >= a - WARM_UP && !p ? 'warm' : 'auto']));
    stages.push({ kind: 'learn', start: from, moves: span(from, own[b - 1].ply, how) });
    from = own[b - 1].ply;
    if (p < parts - 1) {
      const start = Math.max(0, own[a].ply - 2);
      stages.push({ kind: 'part', start, moves: span(start, from, new Map(own.slice(a, b).map((o) => [o.ply, 'recall']))) });
    }
  }
  return [...stages, recall(own)];
}

const recall = (own) => ({ kind: 'recall', start: 0, moves: span(0, own.at(-1).ply, new Map(own.map((o) => [o.ply, 'recall']))) });

// A review of a line up to `until`. `skip` has the plies played out for you, because you have
// already answered them today or have not learned them yet.
export function reviewStages(own, { until = Infinity, skip = new Set() } = {}) {
  const asked = own.filter((o) => o.ply <= until);
  const how = new Map(asked.map((o) => [o.ply, skip.has(o.ply) ? 'auto' : 'review']));
  return [{ kind: 'review', start: 0, moves: span(0, asked.at(-1).ply, how) }];
}

const span = (from, to, how) => Array.from({ length: to - from }, (_, i) => ({ ply: from + i + 1, how: how.get(from + i + 1) || 'auto' }));

export class LineRun {
  constructor(stages) {
    this.stages = stages;
    this.stage = -1;
    this.at = 0;
    this.missed = [];
    this.asked = 0; // moves you found from memory on the last run through, and how many at once
    this.right = 0;
    this.total = stages.reduce((n, s) => n + s.moves.filter((m) => m.how !== 'auto').length, 0);
    this.done = 0;
  }

  // The next thing to do: {stage} when a stage begins, {ply, how} for a move, or null at the end.
  next() {
    const s = this.stages[this.stage];
    if (s && this.at < s.moves.length) return s.moves[this.at++];
    if (this.missed.length && this.stage === this.stages.length - 1) {
      const plies = [...new Set(this.missed)].sort((a, b) => a - b);
      this.missed = [];
      this.total += plies.length;
      this.stages.push({ kind: 'repair', start: null, moves: plies.map((ply) => ({ ply, how: 'repair' })) });
    }
    this.stage++;
    this.at = 0;
    return this.stage < this.stages.length ? { stage: this.stages[this.stage] } : null;
  }

  // Whether the next move, yours or theirs, is played on from the position after `ply`.
  goesOn(ply) {
    const s = this.stages[this.stage];
    if (s && this.at < s.moves.length) return s.moves[this.at].ply === ply + 1;
    return this.stages[this.stage + 1]?.start === ply;
  }

  // A move of yours was played. `clean`: at the first try, without a hint.
  answered({ ply, how }, clean) {
    this.done++;
    const last = this.stage === this.stages.length - 1 || this.stages[this.stage].kind === 'repair';
    if (!clean && how !== 'learn' && last) this.missed.push(ply);
    if (how === 'review' || (how === 'recall' && this.stages[this.stage].kind === 'recall')) {
      this.asked++;
      if (clean) this.right++;
    }
  }

  // Where the run is, to go on from later: LineRun.from() makes the same run of it.
  save() { const { stages, stage, at, missed, asked, right, total, done } = this; return structuredClone({ stages, stage, at, missed, asked, right, total, done }); }
  static from(saved) { return Object.assign(new LineRun([]), structuredClone(saved)); }

  get progress() { return this.total ? this.done / this.total : 0; }
}
