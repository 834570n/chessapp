// Device sync without being asked: when the app opens or comes back to the front, and shortly
// after you practise or edit. It only runs once a GitHub token is saved on this device. In the
// middle of a drill, game or review it waits, unless you put the app away.
import { getSetting, setSetting, writeCount } from './db.js';
import { syncNow } from './sync.js';

const MINUTE = 60 * 1000;
const CHECK_OTHERS = 5 * MINUTE; // how often to look for changes from another device
const SETTLE = MINUTE; // the shortest time between two uploads while the app is in use

// `sync`, `now` and `online` can be replaced in tests.
export class AutoSync {
  constructor({ busy = () => false, onChanged = () => {}, sync = syncNow, now = Date.now, online = () => navigator.onLine } = {}) {
    Object.assign(this, { busy, onChanged, sync, now, online });
    this.last = 0; // the last attempt
    this.synced = -1; // writeCount() at the last good sync
    this.failures = 0;
    this.waitUntil = 0;
  }

  // `leaving`: the app is being put away, so send what is new right now.
  async tick({ leaving = false } = {}) {
    if (this.working || !this.online() || (this.busy() && !leaving)) return false;
    const now = this.now();
    if (now < this.waitUntil) return false;
    const fresh = writeCount() !== this.synced;
    const due = leaving ? fresh : now - this.last >= (fresh ? SETTLE : CHECK_OTHERS);
    if (!due) return false;
    this.working = true;
    try {
      const token = await getSetting('githubToken', '');
      if (!token || !(await getSetting('autoSync', true))) return false;
      this.last = now;
      const before = writeCount();
      const r = await this.sync({ token });
      this.synced = before;
      this.failures = 0;
      await setSetting('syncError', '');
      if (r.changed) await this.onChanged();
      return true;
    } catch (e) {
      // Wait longer after every failure, up to an hour.
      this.waitUntil = now + Math.min(60, 2 ** this.failures++ * 2) * MINUTE;
      await setSetting('syncError', e.message);
      return false;
    } finally { this.working = false; }
  }

  start() {
    setTimeout(() => this.tick(), 3000);
    setInterval(() => { if (document.visibilityState === 'visible') this.tick(); }, MINUTE / 2);
    window.addEventListener('online', () => { this.waitUntil = 0; this.tick(); });
    document.addEventListener('visibilitychange', () => this.tick({ leaving: document.visibilityState === 'hidden' }));
  }
}
