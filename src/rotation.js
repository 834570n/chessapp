// Turning the phone. In a home-screen app, iOS moves the page up by the height of the status bar
// when the phone goes from its side back to upright, and leaves it there; the bars at the top and
// bottom can stay in the wrong place until the page is dragged. So after a turn the page is put back
// where it was, a few times over, because iOS moves it again while it settles. Scrolling a pixel away
// and back also makes iOS place the fixed bars again.
const TIMES = [0, 60, 150, 300, 600, 1000]; // ms after the last change of size

export function steadyRotation() {
  if (!navigator.standalone) return; // only iOS has this, and only in a home-screen app
  let place = window.scrollY; // where the page was last left by you or by the app
  let recent = []; // the scrolling since then: [when, where]
  let settling = [];

  // Scrolling of the last moment does not count yet: iOS may move the page just before it says that
  // the size changed.
  const note = () => {
    while (recent.length && recent[0][0] < performance.now() - 150) place = recent.shift()[1];
  };
  const stop = () => { settling.forEach(clearTimeout); settling = []; };
  const typing = () => !!document.activeElement?.matches('input:not([type=checkbox], [type=radio], [type=range], [type=file]), textarea'); // the keyboard moves the page on purpose
  const putBack = (force) => {
    const vv = window.visualViewport;
    if (typing() || (vv && vv.scale > 1.01)) return;
    const y = Math.max(0, Math.min(place, document.documentElement.scrollHeight - window.innerHeight));
    if (!force && Math.abs(window.scrollY - y) < 1 && !(vv?.offsetTop > 0)) return;
    window.scrollTo(0, y > 0 ? y - 1 : 1);
    window.scrollTo(0, y);
  };

  window.addEventListener('resize', () => {
    note();
    recent = [];
    stop();
    settling = TIMES.map((ms, i) => setTimeout(() => {
      putBack(ms === 0 || ms === 300);
      if (i === TIMES.length - 1) settling = [];
    }, ms));
  });
  // You take over: whatever you do now decides where the page is.
  for (const type of ['touchmove', 'wheel', 'click']) window.addEventListener(type, stop, { capture: true, passive: true });
  window.addEventListener('scroll', () => {
    if (settling.length) return;
    note();
    recent.push([performance.now(), window.scrollY]);
  }, { passive: true });
}
