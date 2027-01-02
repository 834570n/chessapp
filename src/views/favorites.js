// The star that keeps an opening in "My openings", the question that comes with it, and the page to edit them.
import { h, clear, toast } from '../ui.js';
import { ICONS } from '../icons.js';
import { displayName, section } from '../openingMap.js';
import { bySide, loadFavorites, notInPlan, suggested, swapFavorites, toggleFavorite } from '../favorites.js';
import { addOpenings } from '../training.js';
import { sideHead, sidesOf, sideTag } from '../side.js';
import '../favorites.css';

// A star for a map section. `label` writes beside it what it does. changed(on) runs after a tap.
export function starButton(id, on, changed, { label = false } = {}) {
  const words = h('span', {});
  const b = h('button', { class: label ? 'btn small star-btn' : 'star', onclick: async (e) => {
    e.stopPropagation();
    b.disabled = true;
    try { on = await toggleFavorite(id); draw(); await changed?.(on); } catch (err) { toast(err.message, 5000); }
    b.disabled = false;
  } }, h('span', { class: 'star-ico', html: ICONS.star }), label ? words : '');
  const draw = () => {
    b.setAttribute('aria-pressed', String(on));
    if (label) words.textContent = on ? 'In my openings' : 'Add to my openings';
    else b.setAttribute('aria-label', `${displayName(section(id))}: keep in My openings`);
  };
  draw();
  return b;
}

// After adding: whether to learn it too. Null when your plan has it already, or there are no lessons on it.
// learned() runs once the plan has changed.
export async function learnToo(id, learned) {
  const missing = await notInPlan(id);
  if (!missing.length) return null;
  const two = missing.length > 1;
  const sum = missing.reduce((n, m) => n + m.count, 0);
  const add = async ({ unit }) => {
    for (const b of box.querySelectorAll('button')) b.disabled = true;
    try {
      await addOpenings([unit.id]);
      toast(`${unit.name} is in your plan`);
      box.remove();
      learned?.();
    } catch (e) { toast(e.message, 5000); for (const b of box.querySelectorAll('button')) b.disabled = false; }
  };
  const box = h('div', { class: 'card learn-too', role: 'group', 'aria-label': 'Learn it too?' },
    h('h2', {}, 'Added to My openings'),
    h('p', {}, two ? `Do you want to learn it too? There are ${sum} lines, a few at a time. Pick what fits you.` : `Do you want to learn “${missing[0].unit.name}” too? It brings ${sum} lines into your plan, a few at a time.`),
    h('div', { class: 'btnrow' },
      ...missing.map((m) => h('button', { class: 'btn accent', onclick: () => add(m) }, two ? m.unit.name : 'Add to my plan')),
      h('button', { class: 'btn', onclick: () => box.remove() }, 'Just keep it handy')));
  return box;
}

// Shows the question under `after`, or a short word that the opening was added.
export async function starred(id, on, after, learned) {
  for (const old of document.querySelectorAll('.learn-too')) old.remove();
  const box = on ? await learnToo(id, learned) : null;
  if (!after.isConnected) return;
  if (box) { after.after(box); box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } else toast(on ? 'Added to My openings' : 'Taken off My openings. What you learned stays.');
}

// data(): the section index and the guides.
export async function favoritesPage(root, { idx, guides, back }) {
  const ids = await loadFavorites();
  const host = h('div');
  const tags = (id) => sidesOf(id, idx.total(id), guides).map((s) => sideTag(s, s === 'white' ? 'White' : 'Black'));
  const star = (id, on) => { const b = starButton(id, on, async (now) => { const at = b.closest('.fav-row'); await starred(id, now, at, () => {}); if (!host.querySelector('.learn-too')) await list(); }); return b; };
  async function list() {
    const now = await loadFavorites();
    const groups = bySide(now, idx, guides);
    const move = (name, icon, id, other) => h('button', { class: 'fav-move', 'aria-label': `Move ${displayName(section(id))} ${name}`, disabled: !other, html: ICONS[icon], onclick: async () => {
      await swapFavorites(id, other);
      await list();
      const again = host.querySelector(`[data-fav="${id}"]`);
      (again.querySelector(`[data-move=${name}]:not(:disabled)`) || again.querySelector('.fav-move:not(:disabled)'))?.focus();
    }, 'data-move': name });
    const row = (id, i, all) => h('div', { class: 'fav-row', 'data-fav': id }, move('up', 'up', id, all[i - 1]), move('down', 'down', id, all[i + 1]),
      h('b', {}, displayName(section(id))), ...(tags(id).length > 1 ? [h('span', { class: 'side-tags' }, ...tags(id))] : []), star(id, true));
    const more = suggested(now);
    clear(host).append(
      ...groups.map((g) => h('div', { class: 'card' }, g.side ? sideHead(g.side) : h('h2', {}, 'Either side'), ...g.ids.map(row))),
      now.length ? '' : h('p', { class: 'muted' }, 'Nothing here yet.'),
      more.length ? h('div', { class: 'card' }, h('h2', {}, 'Good for beginners'), ...more.map((id) => h('div', { class: 'fav-row' }, h('b', {}, displayName(section(id))), h('span', { class: 'side-tags' }, ...tags(id)), star(id, false)))) : '');
  }
  clear(root).append(
    h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: back }, '‹ Done')),
    h('div', { class: 'section-head' }, h('h2', {}, 'My openings'), h('p', { class: 'section-idea' }, 'Tap a star to take one off. What you learned stays. To add any other opening, tap its star on the Map.')), host);
  await list(ids);
  window.scrollTo(0, 0);
}
