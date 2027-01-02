// The explanations in a line lesson. They stay when the next move is played: each goes on top of the
// newer ones, and you scroll up to read it again. While you are reading further up nothing moves under
// your finger; a button leads back to the newest.
import { h, clear } from './ui.js';

const SLACK = 24; // px from the newest note that do not count as having scrolled up

// `row` is the line below the notes, where the button goes: on a row of its own it would take their room.
export function noteFeed(box, row) {
  let now = null; // the note of the move at hand
  let goal = 0; // where we last scrolled to
  let reading = false; // you have scrolled up
  const newest = h('button', { class: 'btn small line-newest', onclick: () => settle(true) }, 'Newest ↓');

  const end = () => box.scrollHeight - box.clientHeight;
  const mark = () => box.classList.toggle('above', !!now && box.scrollTop > 2);
  const onScroll = () => {
    if (now) reading = box.scrollTop < Math.min(goal, end()) - SLACK;
    if (!reading) newest.remove();
    mark();
  };
  box.addEventListener('scroll', onScroll, { passive: true });

  // Shows the note of the move at hand, whole, unless you are reading further up. `force`: also then.
  function settle(force = false) {
    if (!now) return;
    if (force) reading = false;
    if (reading) { if (now.childElementCount && !newest.isConnected) row.append(newest); return; }
    newest.remove();
    now.classList.remove('tight');
    if (now.offsetHeight > box.clientHeight) now.classList.add('tight'); // a long reason, on a small screen
    const top = now.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTop = Math.min(end(), now.childElementCount ? top : Infinity);
    goal = box.scrollTop;
    mark();
  }
  const sizes = new ResizeObserver(() => requestAnimationFrame(() => settle())); // the phone is turned
  sizes.observe(box);

  return {
    // One text instead of all notes.
    say(...parts) {
      now = null;
      reading = false;
      newest.remove();
      box.classList.remove('tight', 'feed', 'above');
      clear(box).append(...parts);
      box.scrollTop = 0;
      if (box.scrollHeight > box.clientHeight + 1) box.classList.add('tight');
    },
    // The note of the next move, below the others.
    add(...parts) {
      if (now) { now.classList.add('past'); now.classList.remove('tight'); } else clear(box);
      box.classList.remove('tight');
      box.classList.add('feed');
      now = h('div', { class: 'line-note' }, ...parts.filter(Boolean));
      box.append(now);
      settle();
    },
    // Another text for the move at hand.
    change(...parts) {
      clear(now).append(...parts.filter(Boolean));
      settle(true);
    },
    settle,
    // Returns a function that puts everything back as it is now.
    keep() {
      const was = { now, reading, top: box.scrollTop, nodes: [...box.childNodes] };
      return () => {
        box.classList.remove('tight');
        box.classList.add('feed');
        clear(box).append(...was.nodes);
        ({ now } = was);
        box.scrollTop = was.top;
        settle(!was.reading);
      };
    },
    destroy() { sizes.disconnect(); },
  };
}
