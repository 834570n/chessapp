// Bring your own lines: paste moves or a link to a Lichess study, or choose a PGN file; look over what was found;
// then learn it (src/importLines.js). Opened from the first screen, Openings and My plan.
import { h, clear, toast, pickFile } from '../ui.js';
import { allChapters, allSrs } from '../db.js';
import { shortName, readLines, readPasted, saveLines, weigh } from '../importLines.js';
import '../today.css';
import '../puzzles.css';

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function importView(root, params, navigate) {
  let destroyed = false;
  let pasted = '';
  const leave = () => navigate(params.back || 'study', params.backTo || {});
  const bar = (label, go) => h('div', { class: 'toolbar' }, h('button', { class: 'btn small', 'data-back': true, onclick: go }, label));

  function ask() {
    const text = h('textarea', { class: 'input note-input', rows: 6, 'aria-label': 'Moves or study link', placeholder: '1. e4 e5 2. Nf3 Nc6 3. Bb5\nor lichess.org/study/…' });
    text.value = pasted;
    const problem = h('p', { class: 'import-problem', role: 'alert' });
    const buttons = [];
    const read = async (get) => {
      pasted = text.value;
      problem.textContent = '';
      for (const b of buttons) b.disabled = true;
      try {
        const found = await get();
        const have = found && [await allChapters(), await allSrs()];
        if (!destroyed && found) { review(found, have); return; }
      } catch (e) { problem.textContent = e.message; }
      for (const b of buttons) b.disabled = false;
    };
    const file = async () => {
      const f = await pickFile(''); // phones do not know .pgn, and would grey such files out
      if (f) read(() => {
        const found = readLines(f.text, f.name.replace(/\.\w+$/, '') || 'My lines');
        if (!found.items.length) throw new Error(`No chess moves found in ${f.name}. It has to be a PGN file.`);
        return found;
      });
    };
    buttons.push(h('button', { class: 'btn accent', onclick: () => read(() => readPasted(text.value)) }, 'Continue'), h('button', { class: 'btn', onclick: file }, 'Choose a file'));
    clear(root).append(
      bar('‹ Back', leave),
      h('div', { class: 'section-head' }, h('h2', {}, 'Bring your own lines'), h('p', { class: 'section-idea' }, 'Off Book turns them into lessons and reviews, like its own.')),
      h('div', { class: 'card' }, h('h2', {}, 'Paste moves or a Lichess study link'), text, problem, h('div', { class: 'btnrow' }, ...buttons),
        h('p', { class: 'muted small' }, 'The file is PGN, the format chess sites and programs export. Comments and variations come along.')));
    window.scrollTo(0, 0);
  }

  function review({ items, skipped }, [chapters, cards]) {
    const on = new Set(items.filter((i) => !i.whole));
    const go = h('button', { class: 'btn accent', onclick: save });
    async function save() {
      go.disabled = true;
      try {
        const { lines } = await saveLines(items.filter((i) => on.has(i)));
        toast(`${count(lines, 'line')} ready to learn`);
        if (destroyed) return;
        if (params.first) navigate('start', { chosen: true }); else navigate('today', { plan: true });
      } catch (e) { toast(`Import failed: ${e.message}`, 6000); go.disabled = false; }
    }
    const tally = () => {
      const n = items.filter((i) => on.has(i)).reduce((sum, i) => sum + i.lines, 0);
      go.disabled = !n;
      go.textContent = n ? `Learn ${n === 1 ? 'this line' : `these ${n} lines`}` : 'Pick something to learn';
    };
    const row = (item) => {
      const sub = h('span', { class: 'row-sub' });
      const mark = h('span', { class: 'lesson-num', 'aria-hidden': 'true' });
      const box = h('button', { class: 'row slim path-row', role: 'checkbox', onclick: () => { if (on.has(item)) on.delete(item); else on.add(item); draw(); } },
        mark, h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, shortName(item.name, item.study)), sub));
      const sides = ['white', 'black'].map((side) => h('button', { class: 'chip small', role: 'radio', onclick: () => { item.side = side; draw(); } }, side === 'white' ? 'I play White' : 'I play Black'));
      const draw = () => {
        const { lines, replaces, differs } = weigh(item, chapters, cards);
        item.lines = lines;
        box.setAttribute('aria-checked', String(on.has(item)));
        mark.classList.toggle('done', on.has(item));
        mark.textContent = on.has(item) ? '✓' : '';
        sub.textContent = [
          `${count(lines, 'line')}.`,
          item.whole ? 'A whole game, so it makes a long lesson.' : '',
          item.stopped ? `Cut off at ${item.stopped}, which is not a legal move there.` : '',
          replaces ? 'Takes the place of the one you imported before.' : '',
          differs ? `In ${count(differs, 'position')} you already play another move. Both will count as right.` : '',
        ].filter(Boolean).join(' ');
        sides.forEach((b, i) => { const is = item.side === ['white', 'black'][i]; b.classList.toggle('active', is); b.setAttribute('aria-checked', String(is)); });
        tally();
      };
      const el = h('div', { class: 'import-item' }, box, h('div', { class: 'chips', role: 'radiogroup', 'aria-label': `Your side in ${item.name}` }, ...sides));
      draw();
      return el;
    };
    const rows = items.map(row);
    tally();
    clear(root).append(
      bar('‹ Back', ask),
      h('div', { class: 'section-head' }, h('h2', {}, `Found ${items.length === 1 ? 'one chapter' : `${items.length} chapters`}`),
        h('p', { class: 'section-idea' }, items.every((i) => i.sure) ? 'Pick what you want to learn.' : 'Pick what you want to learn, and check which side you play.'),
        skipped ? h('p', { class: 'muted small' }, `${skipped} left out: no moves, or another kind of chess.`) : ''),
      h('div', { class: 'card import-list' }, ...rows),
      h('div', { class: 'btnrow import-go' }, go));
    window.scrollTo(0, 0);
  }

  ask();
  return { destroy() { destroyed = true; }, busy: () => true };
}
