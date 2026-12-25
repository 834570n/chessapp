// Engine service: one UCI interface over three backends.
//  - 'lite': Stockfish 19 lite (single-threaded WASM, 1.8 MB, bundled, always offline)
//  - 'full': Stockfish 19 full network (single-threaded WASM, ~94 MB, optional download, cached offline)
//  - 'bridge': native Stockfish 19 on the desktop via ws://localhost bridge (bridge/sf_bridge.py)
import { Chess } from 'chess.js';

const ENGINE_FILES = {
  lite: 'engine/stockfish-19-lite-single.js',
  full: 'engine/stockfish-19-single.js',
};

class UciTransport {
  constructor(kind, bridgeUrl) {
    this.kind = kind;
    this.listeners = new Set();
    this.ready = new Promise((resolve, reject) => {
      if (kind === 'bridge') {
        const ws = new WebSocket(bridgeUrl);
        this.ws = ws;
        const t = setTimeout(() => reject(new Error('Desktop engine bridge not reachable')), 3000);
        ws.onopen = () => { clearTimeout(t); resolve(); };
        ws.onerror = () => { clearTimeout(t); reject(new Error('Desktop engine bridge not reachable')); };
        ws.onmessage = (e) => String(e.data).split('\n').forEach((l) => l && this.emit(l));
        ws.onclose = () => this.emit('__closed__');
      } else {
        const url = new URL(ENGINE_FILES[kind], document.baseURI).href;
        this.worker = new Worker(url);
        this.worker.onmessage = (e) => this.emit(typeof e.data === 'string' ? e.data : String(e.data));
        this.worker.onerror = (e) => reject(new Error(`Engine failed to load: ${e.message || 'unknown error'}`));
        resolve();
      }
    });
  }
  emit(line) { for (const l of this.listeners) l(line); }
  send(cmd) {
    if (this.ws) this.ws.send(cmd);
    else this.worker.postMessage(cmd);
  }
  close() {
    try { this.send('quit'); } catch (e) { /* ignore */ }
    if (this.ws) this.ws.close();
    if (this.worker) this.worker.terminate();
    this.emit('__closed__'); // a terminated worker says nothing itself
  }
}

export function parseInfo(line) {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  const tok = line.split(' ');
  const info = { multipv: 1 };
  for (let i = 1; i < tok.length; i++) {
    const t = tok[i];
    if (t === 'depth') info.depth = Number(tok[++i]);
    else if (t === 'seldepth') info.seldepth = Number(tok[++i]);
    else if (t === 'multipv') info.multipv = Number(tok[++i]);
    else if (t === 'nodes') info.nodes = Number(tok[++i]);
    else if (t === 'nps') info.nps = Number(tok[++i]);
    else if (t === 'score') {
      const type = tok[++i]; const v = Number(tok[++i]);
      if (type === 'cp') info.cp = v; else if (type === 'mate') info.mate = v;
      if (tok[i + 1] === 'lowerbound' || tok[i + 1] === 'upperbound') { info.bound = tok[++i]; }
    } else if (t === 'pv') { info.pv = tok.slice(i + 1); break; }
  }
  return info;
}

// Convert UCI pv to SAN from a FEN.
export function pvToSan(fen, pv, max = 10) {
  const ch = new Chess(fen);
  const out = [];
  for (const u of pv.slice(0, max)) {
    try {
      const mv = ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      out.push(mv.san);
    } catch (e) { break; }
  }
  return out;
}

// Score from White's point of view, in pawns (mate as +/-100).
export function whiteScore(fen, info) {
  const stm = fen.split(' ')[1];
  const sign = stm === 'w' ? 1 : -1;
  if (info.mate !== undefined) return sign * (info.mate > 0 ? 100 : -100);
  return sign * (info.cp || 0) / 100;
}

export function formatScore(fen, info) {
  const stm = fen.split(' ')[1];
  const sign = stm === 'w' ? 1 : -1;
  if (info.mate !== undefined) {
    const m = sign * info.mate;
    return m > 0 ? `#${m}` : `#-${-m}`;
  }
  const v = (sign * (info.cp || 0)) / 100;
  return (v > 0 ? '+' : '') + v.toFixed(2);
}

export class Engine {
  constructor() {
    this.transport = null;
    this.kind = null;
    this.busy = null; // current job
    this.jobs = new Set(); // the current job and those waiting for it
    this.queue = Promise.resolve();
    this.name = '';
  }

  async start(kind = 'lite', bridgeUrl = 'ws://localhost:8765') {
    if (this.transport && this.kind === kind) return;
    // Running on the fallback engine: try the wanted one again, but not in the middle of a job.
    if (this.transport && this.busy && this.wanted === kind) return;
    this.wanted = kind;
    this.stopTransport();
    let t = new UciTransport(kind, bridgeUrl);
    try {
      await t.ready;
    } catch (e) {
      t.close();
      if (kind !== 'lite') {
        this.fallbackReason = e.message;
        t = new UciTransport('lite');
        await t.ready;
        kind = 'lite';
      } else throw e;
    }
    this.transport = t;
    this.kind = kind;
    await this.handshake();
  }

  handshake() {
    return new Promise((resolve) => {
      const onLine = (l) => {
        if (l.startsWith('id name')) this.name = l.slice(8);
        if (l === 'uciok') { this.transport.send('isready'); }
        if (l === 'readyok') { this.transport.listeners.delete(onLine); resolve(); }
      };
      this.transport.listeners.add(onLine);
      this.transport.send('uci');
    });
  }

  stopTransport() {
    if (this.transport) this.transport.close();
    this.transport = null;
    this.kind = null;
  }

  // Stop `owner`'s analysis (the `owner` given to analyse) and drop its waiting jobs. Other
  // jobs are left alone: a game review has to reach full depth at every position, whatever
  // the boards on screen do meanwhile.
  stop(owner) {
    for (const job of this.jobs) if (job.owner === owner) job.cancelled = true;
    if (this.transport && this.busy && this.busy.owner === owner) this.transport.send('stop');
  }

  // Analyse a position. onInfo receives {lines: [{multipv, depth, cp|mate, pv, san, score}], depth}.
  // Resolves with the final lines when bestmove arrives (none if stopped before it began).
  // Rejects if the engine is shut down first, so half a search never passes for a result.
  analyse(fen, { depth = 18, multipv = 1, movetime = null, owner = null } = {}, onInfo = null) {
    const job = { fen, owner, cancelled: false };
    this.jobs.add(job);
    const run = () => new Promise((resolve, reject) => {
      if (job.cancelled) { resolve([]); return; }
      const t = this.transport;
      if (!t) { reject(new Error('The engine is not running')); return; }
      const lines = new Map();
      let lastDepth = 0;
      this.busy = job;
      const onLine = (l) => {
        if (l === '__closed__') { t.listeners.delete(onLine); this.busy = null; reject(new Error('The engine was shut down before it finished')); return; }
        const info = parseInfo(l);
        if (info && info.pv && !info.bound) {
          info.san = pvToSan(fen, info.pv);
          info.score = whiteScore(fen, info);
          info.label = formatScore(fen, info);
          lines.set(info.multipv, info);
          if (info.depth >= lastDepth) lastDepth = info.depth;
          if (onInfo) onInfo({ depth: lastDepth, lines: [...lines.values()].sort((a, b) => a.multipv - b.multipv) });
        }
        if (l.startsWith('bestmove')) {
          t.listeners.delete(onLine);
          this.busy = null;
          resolve([...lines.values()].sort((a, b) => a.multipv - b.multipv));
        }
      };
      t.listeners.add(onLine);
      t.send('stop');
      t.send(`setoption name MultiPV value ${multipv}`);
      t.send(`position fen ${fen}`);
      t.send(movetime ? `go movetime ${movetime}` : `go depth ${depth}`);
    });
    // serialize jobs
    const p = this.queue.then(run).finally(() => this.jobs.delete(job));
    this.queue = p.catch(() => {});
    return p;
  }
}

export const engine = new Engine();

// Is the full engine already downloaded into the offline cache?
export async function fullEngineCached() {
  if (!('caches' in window)) return false;
  const names = await caches.keys();
  for (const n of names) {
    const c = await caches.open(n);
    const hit = await c.match(new URL(ENGINE_FILES.full.replace('.js', '.wasm'), document.baseURI).href);
    if (hit) return true;
  }
  return false;
}

// Download the full engine into the runtime cache (service worker caches it on fetch).
export async function downloadFullEngine(onProgress) {
  const base = document.baseURI;
  const js = new URL(ENGINE_FILES.full, base).href;
  const wasm = new URL(ENGINE_FILES.full.replace('.js', '.wasm'), base).href;
  await fetch(js);
  const res = await fetch(wasm);
  const total = Number(res.headers.get('content-length')) || 99169054;
  const reader = res.body.getReader();
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.length;
    if (onProgress) onProgress(got / total);
  }
  // Store explicitly too, in case the service worker is not controlling yet.
  await new Promise((r) => setTimeout(r, 1500)); // let the service worker finish writing its copy
  const cache = await caches.open('engine-full');
  if (!(await fullEngineCached())) await cache.add(wasm);
  if (!(await cache.match(js))) await cache.add(js);
}
