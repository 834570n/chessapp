// @vitest-environment jsdom
import { readFileSync, readdirSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_THEME, THEMES, applyTheme, chooseTheme, currentTheme, pieceImage } from '../src/themes/index.js';
import { THEME_IDS } from '../src/themes/ids.js';

const read = (path) => readFileSync(path, 'utf8');
const all = readdirSync('src/themes').filter((f) => f.endsWith('.css')).map((f) => read(`src/themes/${f}`)).join('\n'); // some share a file
// The variables set in the block that starts with this selector.
function variables(css, selector) {
  const at = css.indexOf(`${selector} {`);
  const block = css.slice(at, css.indexOf('\n}', at));
  return new Set([...block.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
}

describe('themes', () => {
  beforeEach(() => localStorage.clear());

  it('lists the same themes for the app and for the browser checks', () => {
    expect(THEMES.map((t) => t.id)).toEqual(THEME_IDS);
  });

  // The previews in Settings show every theme inside another one, so a missing variable would leak in.
  it.each(THEME_IDS.filter((id) => id !== 'classic'))('%s sets every variable that Classic sets', (id) => {
    const classic = variables(read('src/style.css'), ':root, [data-theme="classic"]');
    const own = variables(all, `[data-theme="${id}"]`);
    expect(classic.size).toBeGreaterThan(20);
    expect([...classic].filter((v) => !own.has(v))).toEqual([]);
  });

  it('starts with the punk poster, also when the saved theme no longer exists', () => {
    expect(DEFAULT_THEME).toBe('poster');
    expect(currentTheme()).toBe('poster');
    localStorage.setItem('theme', 'gone');
    expect(currentTheme()).toBe('poster');
  });

  it('applies and remembers a choice', () => {
    chooseTheme('neon');
    expect(document.documentElement.dataset.theme).toBe('neon');
    expect(currentTheme()).toBe('neon');
    expect(document.getElementById('theme-pieces').textContent.match(/background-image/g)).toHaveLength(12);
    applyTheme('classic');
    expect(document.getElementById('theme-pieces').textContent).toBe('');
  });

  it.each(THEME_IDS)('%s draws all twelve pieces, each different', (id) => {
    const drawn = ['white', 'black'].flatMap((side) => ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'].map((role) => pieceImage(id, role, side)));
    expect(new Set(drawn).size).toBe(12);
    for (const url of drawn) {
      const svg = atob(url.match(/base64,([^"]+)/)[1]);
      expect(svg).toContain('<svg');
      expect(svg).not.toContain('undefined');
    }
  });
});
