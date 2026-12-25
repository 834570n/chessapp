// The phone's Back button (and the browser's) goes back one screen inside the app, and leaves
// the app only from the Today page. It does what the button marked `data-back` on the screen
// does; on a tab's first screen it opens Today.
//
// Every screen you open adds an entry to the browser's history, so that Back has something to
// use up. Too many entries do no harm: they are dropped once you are on Today.
import { hasUnsavedWork } from './board.js';

const MAX = 40; // browsers keep 50

export function backButton({ main, goHome, isHome, openHash }) {
  let at = history.state?.at ?? 0; // our place in the history; it survives a reload
  let screen = null; // the back button of the screen on view
  let byBack = false; // the change on screen comes from going back, not from opening something
  let dropping = false;
  history.replaceState({ at }, '');

  const button = () => main.querySelector('[data-back]');
  const push = (hash = location.hash) => {
    if (at < MAX) history.pushState({ at: ++at }, '', hash);
  };

  function goBack() {
    byBack = true;
    const b = button();
    if (b) b.click();
    else if (!isHome()) goHome();
    // "Leave without saving?" was answered with no: this screen still needs its entry.
    if (b && b.isConnected && hasUnsavedWork()) push();
  }

  window.addEventListener('popstate', (e) => {
    if (dropping) { dropping = false; at = e.state?.at ?? 0; history.replaceState({ at }, '', '#today'); return; }
    if (!e.state) { // an address typed by hand
      history.replaceState({ at: ++at }, '');
      openHash(location.hash.slice(1));
      return;
    }
    const back = e.state.at < at;
    at = e.state.at;
    if (back) goBack();
    else settle();
  });

  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => { byBack = false; }, true);
  main.addEventListener('click', (e) => { if (e.target.closest?.('[data-back]')) byBack = true; }, true);

  // After the screen changed: count a newly opened one, and drop what is left over on Today.
  function settle() {
    const b = button();
    if (b && b !== screen && !byBack) push();
    screen = b;
    if (!b && isHome() && at > 0 && !dropping) { dropping = true; history.go(-at); }
  }
  new MutationObserver(settle).observe(main, { childList: true, subtree: true });

  // Called when another tab opens.
  return {
    opened(hash) {
      if (byBack || hash === '#today') history.replaceState({ at }, '', hash);
      else push(hash);
    },
  };
}
