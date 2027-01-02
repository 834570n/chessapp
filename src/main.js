import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.brown.css';
import 'chessground/assets/chessground.cburnett.css';
import './style.css';
import { applyTheme } from './themes/index.js';
import { smoothPages, wakeSound } from './feel.js';
import { APP_ICONS } from './icons.js';
import { leaving, reportOpen } from './report.js';
import { registerSW } from 'virtual:pwa-register';
import { h, clear, toast } from './ui.js';
import { seedIfNeeded } from './repertoire.js';
import { syncSrsFromChapters } from './srs.js';
import { importView } from './views/import.js';
import { needsChoice, startTraining } from './training.js';
import { startView } from './views/start.js';
import { todayView } from './views/today.js';
import { studyView } from './views/study.js';
import { practiceView } from './views/practice.js';
import { challengeView } from './views/challenge.js';
import { examView } from './views/exam.js';
import { progressView } from './views/progress.js';
import { mistakesView } from './views/mistakes.js';
import { puzzlesView } from './views/puzzles.js';
import { ladderView } from './views/ladder.js';
import { visionView } from './views/vision.js';
import { drillView } from './views/drill.js';
import { gamesView } from './views/games.js';
import { libraryView } from './views/library.js';
import { settingsView } from './views/settings.js';
import { hasUnsavedWork, boardOpen } from './board.js';
import { reviewsRunning } from './chesscom.js';
import { runningBatch } from './mistakes.js';
import { backButton } from './back.js';
import { steadyRotation } from './rotation.js';
import { AutoSync } from './autoSync.js';
import { invalidateLocalExplorer } from './explorer.js';

applyTheme();
window.addEventListener('pointerdown', wakeSound, { capture: true });

const TABS = [
  { id: 'today', label: 'Today', view: todayView },
  { id: 'study', label: 'Openings', view: studyView },
  { id: 'drill', label: 'Drill', view: drillView },
  { id: 'games', label: 'My Games', view: gamesView },
  { id: 'library', view: libraryView, hidden: true, under: 'games' },
  { id: 'settings', label: 'Settings', view: settingsView, hidden: true },
  { id: 'play', view: practiceView, hidden: true, under: 'today' },
  { id: 'ladder', view: ladderView, hidden: true, under: 'drill' },
  { id: 'puzzles', view: puzzlesView, hidden: true, under: 'drill' },
  { id: 'challenge', view: challengeView, hidden: true, under: 'drill' },
  { id: 'vision', view: visionView, hidden: true, under: 'drill' },
  { id: 'progress', view: progressView, hidden: true, under: 'today' },
  { id: 'exam', view: examView, hidden: true, under: 'today' },
  { id: 'start', view: startView, hidden: true, under: 'today' },
  { id: 'import', view: importView, hidden: true, under: 'study' },
  { id: 'mistakes', view: mistakesView, hidden: true, under: 'games' },
];

const app = document.getElementById('app');
const main = h('main', { id: 'main' });
const nav = h('nav', { id: 'tabs' });
const status = h('div', { id: 'netstatus' });
const gear = h('button', { id: 'gear', 'data-tab': 'settings', title: 'Settings', 'aria-label': 'Settings', onclick: () => navigate('settings'), html: APP_ICONS.settings });
app.append(h('header', { id: 'top' }, h('span', { class: 'brand', html: `${APP_ICONS.brand}<span>Off Book</span>` }), h('div', { class: 'spacer' }), status, gear), main, nav);

smoothPages(main);
steadyRotation();

let current = null;
let currentTab = null;
main.addEventListener('click', (e) => { if (e.target.closest?.('[data-back]')) leaving(main, currentTab); }, true); // for a report (report.js)
let choosing = false; // a new player who has not picked an opening yet: everything but Settings waits for that
export function navigate(tabId, params = {}) {
  if (tabId === 'start') choosing = !params.chosen;
  if (choosing && !['settings', 'import'].includes(tabId)) tabId = 'start'; else if (tabId === 'start') tabId = 'today';
  const tab = TABS.find((t) => t.id === tabId) || TABS[0];
  if (current && current.canLeave && !current.canLeave()) return;
  leaving(main, currentTab);
  if (current && current.destroy) current.destroy();
  for (const b of [...nav.children, gear]) b.classList.toggle('active', b.dataset.tab === (tab.under || tab.id));
  clear(main);
  if (tab.id !== currentTab) { const first = !currentTab; currentTab = tab.id; if (!first) back.opened(`#${tab.id}`); }
  current = tab.view(main, params, navigate) || null;
}

const back = backButton({ main, goHome: () => navigate('today'), isHome: () => currentTab === 'today' || currentTab === 'start', openHash: (id) => navigate(id) });

// Panels deep inside a view (the explorer's game lists) open other tabs through this event.
window.addEventListener('app:navigate', (e) => navigate(e.detail.tab, e.detail.params || {}));

for (const t of TABS.filter((x) => !x.hidden)) {
  nav.append(h('button', { 'data-tab': t.id, onclick: () => { navigate(t.id); reloadIfReady(); } }, h('span', { class: 'ti', html: APP_ICONS[t.id] }), h('span', { class: 'tl' }, t.label)));
}

function updateNet() {
  status.textContent = navigator.onLine ? '' : 'Offline';
  status.classList.toggle('off', !navigator.onLine);
}
window.addEventListener('online', updateNet);
window.addEventListener('offline', updateNet);
updateNet();

// A home-screen app on iPhone is resumed from the background rather than relaunched, so it
// would only notice a new version on a cold start. Check whenever the app comes back to the
// foreground (and hourly), unless there are unsaved edits: an update reloads the page.
// A new version reloads the page once it is installed. In the middle of a drill, lesson, game or
// review that waits until you move to another tab, or put the app away.
let updateReady = false;
const busy = () => reportOpen() || !!current?.busy?.() || boardOpen() || reviewsRunning() || !!runningBatch();
function reloadIfReady() {
  if (updateReady && !busy()) { updateReady = false; location.reload(); }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') reloadIfReady(); });

// Another device's progress came in: show it, unless you are in the middle of something.
async function showSynced() {
  await seedIfNeeded(); // the other device may learn more openings
  await syncSrsFromChapters();
  invalidateLocalExplorer();
  if (choosing && !(await needsChoice())) { choosing = false; if (currentTab === 'start') navigate('today'); return; }
  if (currentTab !== 'today' || busy() || main.querySelector('[data-back]')) return;
  const y = window.scrollY;
  navigate('today');
  requestAnimationFrame(() => window.scrollTo(0, y));
}

registerSW({
  immediate: true,
  onNeedReload() { updateReady = true; reloadIfReady(); },
  onOfflineReady() { toast('Ready to work offline'); },
  onNeedRefresh() { toast('Update available: reopen the app to load it', 5000); },
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => { if (navigator.onLine && !hasUnsavedWork()) reg.update().catch(() => {}); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    setInterval(check, 60 * 60 * 1000);
  },
});

(async () => {
  main.append(h('div', { class: 'loading' }, 'Loading…'));
  try {
    await startTraining();
    const seeded = await seedIfNeeded();
    if (seeded) await syncSrsFromChapters();
  } catch (e) {
    toast(`Setup error: ${e.message}`, 6000);
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  choosing = await needsChoice().catch(() => false);
  navigate((location.hash || '#today').slice(1));
  new AutoSync({ busy, onChanged: showSynced }).start();
})();
