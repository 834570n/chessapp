// Settings, on two pages. Everyday: your accounts, progress, daily goal, sound and theme. Advanced: the explorer's
// Lichess token and levels, the engine, device sync and the bundled files.
import { h, clear, toast, download, pickFile, fmtDate } from '../ui.js';
import { getSetting, setSetting, exportBackup, wipeAll } from '../db.js';
import { engine, fullEngineCached, downloadFullEngine } from '../engine.js';
import { seedIfNeeded } from '../repertoire.js';
import { syncSrsFromChapters } from '../srs.js';
import { invalidateLocalExplorer } from '../explorer.js';
import { DEFAULT_RATINGS, RATING_BANDS, bandLabel, bandsForChessCom, levelText } from '../explorerPanel.js';
import { THEMES, currentTheme, chooseTheme, pieceImage } from '../themes/index.js';
import { syncNow, importBackup } from '../sync.js';
import { openReport } from '../report.js';
import { setSound, sound, soundOn } from '../feel.js';

// A small picture of a theme, made with its real colours, lettering and pieces.
const SHOT = [['rook', 'black'], null, ['bishop', 'black'], ['king', 'black'], null, ['knight', 'white'], ['pawn', 'white'], null];
function themeShot(id) {
  return h('span', { class: 'theme-shot', 'data-theme': id, 'aria-hidden': 'true' },
    h('span', { class: 'ts-hero' }, 'e4 e5', h('i')),
    h('span', { class: 'ts-board' }, ...SHOT.map((p) => h('i', p ? { class: p[0] === 'knight' ? 'last' : '', style: { backgroundImage: pieceImage(id, ...p) } } : {}))));
}

function themeCard() {
  const picks = THEMES.map((t) => h('button', { class: 'theme-pick', 'aria-pressed': String(t.id === currentTheme()), onclick: () => {
    chooseTheme(t.id);
    THEMES.forEach((x, i) => picks[i].setAttribute('aria-pressed', String(x.id === t.id)));
  } }, themeShot(t.id), h('b', {}, t.name), h('small', {}, t.about)));
  return h('div', { class: 'card' }, h('h2', {}, 'Theme'), h('p', { class: 'muted' }, 'Tap one to use it on this device.'), h('div', { class: 'themes' }, ...picks));
}

function soundCard() {
  const box = h('input', { type: 'checkbox', checked: soundOn() });
  box.addEventListener('change', () => { setSound(box.checked); sound('done'); });
  return h('div', { class: 'card' }, h('h2', {}, 'Sound'), h('label', { class: 'check' }, box, ' Play sounds for moves and answers'),
    h('p', { class: 'muted small' }, 'Kept on this device. On an iPhone the silent switch turns them off too.'));
}

export function settingsView(root, params = {}) {
  let page = params.page || 'everyday'; // what most people need; the rest is under Advanced
  const open = (id) => { page = id; render().then(() => window.scrollTo(0, 0)); };

  let drawing = 0; // only the latest drawing shows: opening Settings twice in a row must not show it twice
  async function render() {
    const mine = ++drawing;
    clear(root);
    const s = {
      user: await getSetting('chesscomUser', ''),
      months: await getSetting('syncMonths', 6),
      kind: await getSetting('engineKind', 'lite'),
      bridge: await getSetting('bridgeUrl', 'ws://localhost:8765'),
      depth: await getSetting('engineDepth', 20),
      multipv: await getSetting('engineMultiPv', 3),
      gameDepth: await getSetting('gameDepth', 12),
      goal: await getSetting('dailyGoal', 20),
    };
    const cached = await fullEngineCached();
    const ex = {
      token: await getSetting('lichessToken', ''),
      speeds: await getSetting('explorerSpeeds', ['blitz', 'rapid', 'classical']),
      ratings: await getSetting('explorerRatings', DEFAULT_RATINGS),
    };
    const gh = { token: await getSetting('githubToken', ''), last: await getSetting('lastDeviceSync', 0), auto: await getSetting('autoSync', true), error: await getSetting('syncError', '') };

    const field = (label, input, help) => h('label', { class: 'field' }, h('span', {}, label), input, help ? h('small', { class: 'muted' }, help) : '');
    const num = (key, val, min, max) => { const i = h('input', { class: 'input', type: 'number', min, max, value: val }); i.addEventListener('change', () => setSetting(key, Number(i.value))); return i; };

    const user = h('input', { class: 'input', value: s.user, placeholder: 'username' });
    user.addEventListener('change', () => setSetting('chesscomUser', user.value.trim()));
    const liUser = h('input', { class: 'input', value: await getSetting('lichessUser', ''), placeholder: 'username', autocapitalize: 'off', autocorrect: 'off' });
    liUser.addEventListener('change', async () => { await setSetting('lichessUser', liUser.value.trim()); await setSetting('lichessSince', 0); });

    const kind = h('select', { class: 'select' },
      h('option', { value: 'lite' }, 'Stockfish 19 lite: built in, 1.8 MB, fastest'),
      h('option', { value: 'full' }, `Stockfish 19 full network: 94 MB${cached ? ' (downloaded)' : ' (download needed)'}`),
      h('option', { value: 'bridge' }, 'Native Stockfish 19 on this desktop (bridge)'));
    kind.value = s.kind;
    kind.addEventListener('change', async () => {
      let justDownloaded = false;
      if (kind.value === 'full' && !(await fullEngineCached())) {
        if (!navigator.onLine) { toast('Connect once to download the full engine'); kind.value = s.kind; return; }
        if (!confirm('Download the full Stockfish 19 network (about 94 MB)? It is stored for offline use.')) { kind.value = s.kind; return; }
        const bar = h('div', { class: 'progress' }, h('div'));
        kind.after(bar);
        try { await downloadFullEngine((p) => (bar.firstChild.style.width = `${Math.round(p * 100)}%`)); }
        catch (e) { toast(`Download failed: ${e.message}`); kind.value = s.kind; return; }
        justDownloaded = true;
      }
      await setSetting('engineKind', kind.value);
      engine.stopTransport();
      toast(justDownloaded ? 'Full Stockfish 19 downloaded and selected; it now works offline' : 'Engine setting saved');
      render();
    });
    const bridge = h('input', { class: 'input', value: s.bridge });
    bridge.addEventListener('change', () => setSetting('bridgeUrl', bridge.value.trim()));
    const testBtn = h('button', { class: 'btn small', onclick: async () => {
      testBtn.disabled = true;
      try {
        engine.stopTransport();
        await engine.start(await getSetting('engineKind', 'lite'), await getSetting('bridgeUrl', 'ws://localhost:8765'));
        const t0 = performance.now();
        const lines = await engine.analyse('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', { depth: 16 });
        const ms = Math.round(performance.now() - t0);
        toast(`${engine.name} (${engine.kind}${engine.fallbackReason ? ', fell back' : ''}): depth 16 in ${ms} ms, ${lines[0]?.nps ? Math.round(lines[0].nps / 1000) + ' kn/s' : ''}`, 5000);
      } catch (e) { toast(e.message); }
      testBtn.disabled = false;
    } }, 'Test engine');

    const token = h('input', { class: 'input', type: 'password', value: ex.token, placeholder: 'lip_…', autocomplete: 'off' });
    token.addEventListener('change', () => { setSetting('lichessToken', token.value.trim()); toast('Lichess token saved on this device'); });
    const toggles = (key, all, chosen, label = (x) => String(x)) => h('div', { class: 'chips' }, ...all.map((v) => {
      const b = h('button', { class: `chip small ${chosen.includes(v) ? 'active' : ''}`, onclick: async () => {
        const cur = new Set(await getSetting(key, chosen));
        if (cur.has(v)) cur.delete(v); else cur.add(v);
        const next = all.filter((x) => cur.has(x));
        if (!next.length) return toast('Keep at least one');
        await setSetting(key, next);
        b.classList.toggle('active', cur.has(v));
      } }, label(v));
      return b;
    }));

    // Your level: a Chess.com rating picks the matching Lichess rating bands.
    const ccRating = h('input', { class: 'input', type: 'number', min: 100, max: 3000, placeholder: 'e.g. 900', value: await getSetting('chesscomRating', '') });
    ccRating.addEventListener('change', async () => {
      const r = Number(ccRating.value);
      if (!r) return;
      await setSetting('chesscomRating', r);
      await setSetting('explorerRatings', bandsForChessCom(r));
      toast(`Club level set to Lichess ${levelText(bandsForChessCom(r))}`);
      render();
    });

    const ghToken = h('input', { class: 'input', type: 'password', value: gh.token, placeholder: 'github_pat_… or ghp_…', autocomplete: 'off' });
    ghToken.addEventListener('change', () => { setSetting('githubToken', ghToken.value.trim()); toast('GitHub token saved on this device'); });
    const syncStatus = h('span', { class: 'muted small' }, gh.error ? `Last sync failed: ${gh.error}` : gh.last ? `Last synced ${fmtDate(gh.last)}, ${new Date(gh.last).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : 'Not synced yet');
    const auto = h('input', { type: 'checkbox', checked: gh.auto });
    auto.addEventListener('change', () => setSetting('autoSync', auto.checked));
    const syncBtn = h('button', { class: 'btn accent', onclick: async () => {
      if (!navigator.onLine) return toast('Sync needs a connection');
      syncBtn.disabled = true;
      try {
        const r = await syncNow({ token: await getSetting('githubToken', ''), onProgress: (m) => (syncStatus.textContent = m) });
        await setSetting('syncError', '');
        await seedIfNeeded(); // the other device may learn more openings
        await syncSrsFromChapters();
        invalidateLocalExplorer();
        toast(`Synced: ${r.chapters} chapters, ${r.cards} drill positions, ${r.games} games`, 5000);
        render();
      } catch (e) { syncStatus.textContent = ''; toast(e.message, 6000); syncBtn.disabled = false; }
    } }, 'Sync now');

    const progress = h('div', { class: 'card' }, h('h2', {}, 'Your progress'),
      gh.token ? h('p', {}, 'Your devices keep each other up to date.')
        : h('p', {}, 'Everything is saved on this device. Keep a backup file, or bring one in to go on here where you were.'),
      h('div', { class: 'btnrow' },
          h('button', { class: 'btn', onclick: async () => download(`off-book-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await exportBackup())) }, 'Export backup'),
          h('button', { class: 'btn', onclick: async () => {
            const f = await pickFile('.json,application/json');
            if (!f) return;
            try { await importBackup(JSON.parse(f.text)); await seedIfNeeded(); await syncSrsFromChapters(); invalidateLocalExplorer(); toast('Backup imported'); render(); } catch (e) { toast(e.message); }
          } }, 'Import backup')),
      gh.token ? h('div', { class: 'btnrow' }, syncBtn, syncStatus) : h('p', { class: 'muted small' }, 'You can also ', h('button', { class: 'term', onclick: () => open('advanced') }, 'sync your devices'), '.'));
    const tabs = h('div', { class: 'chips page-tabs' }, ...[['everyday', 'Everyday'], ['advanced', 'Advanced']].map(([id, label]) => h('button', { class: `chip ${page === id ? 'active' : ''}`, 'aria-pressed': String(page === id), onclick: () => open(id) }, label)));
    if (mine !== drawing) return;
    root.append(tabs, ...(page === 'everyday' ? [
      h('div', { class: 'card' }, h('h2', {}, 'Your games'),
        field('Chess.com username', user),
        field('Lichess username', liUser, 'Optional. My Games syncs both; games appear together everywhere.'),
        field('Your Chess.com rating', ccRating, 'Picks the players “Club” shows in the opening explorer. You can change them under Advanced.')),
      progress,
      h('div', { class: 'card' }, h('h2', {}, 'Training'),
        field('Moves to review each day', num('dailyGoal', s.goal, 1, 500), 'Your goal on the Drill page.')),
      soundCard(),
      themeCard(),
      h('div', { class: 'card' }, h('h2', {}, 'Something wrong?'), h('p', { class: 'muted' }, 'A wrong move or text, something broken, or an idea. The page and position you were just on go along.'),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn', onclick: openReport }, 'Report a problem'))),
    ] : [
      h('div', { class: 'card' }, h('h2', {}, 'Opening explorer'),
        h('p', { class: 'muted' }, 'Masters works without an account. Club (Lichess players at your level) and "Masters vs club" need a free Lichess account and a personal API token. Positions you have looked at are saved for offline use.'),
        field('Lichess API token', token, h('span', {}, 'Create one at ', h('a', { href: 'https://lichess.org/account/oauth/token/create?description=Off+Book', target: '_blank', rel: 'noopener' }, 'lichess.org/account/oauth/token'), ' (no permission boxes need ticking) and paste it here. It stays on this device and is only sent to Lichess.')),
        field(`Club level: player ratings (now ${levelText(ex.ratings)})`, toggles('explorerRatings', RATING_BANDS, ex.ratings, bandLabel)),
        field('Club level: time controls', toggles('explorerSpeeds', ['bullet', 'blitz', 'rapid', 'classical', 'correspondence'], ex.speeds))),
      h('div', { class: 'card' }, h('h2', {}, 'Game download'),
        field('Chess.com months to sync', num('syncMonths', s.months, 1, 120), 'Older months are only fetched once; the current month is refreshed on every sync.')),
      h('div', { class: 'card' }, h('h2', {}, 'Engine'),
        field('Engine', kind, 'Lite and full both run offline inside the app. The bridge uses native Stockfish 19 for maximum speed (desktop only; see README).'),
        s.kind === 'bridge' ? field('Bridge address', bridge) : '',
        field('Analysis depth', num('engineDepth', s.depth, 8, 40)),
        field('Lines shown (MultiPV)', num('engineMultiPv', s.multipv, 1, 5)),
        field('Depth for game reviews', num('gameDepth', s.gameDepth, 8, 24), 'Per move. 12 is quick on a phone; raise it on desktop.'),
        testBtn),
      h('div', { class: 'card' }, h('h2', {}, 'Sync between devices'),
        h('p', { class: 'muted' }, 'Keeps chapters, drill progress, games and your study settings the same on your phone and computer, through a secret gist in your GitHub account. Each sync merges both ways: the newest edit of a chapter wins, deletions carry over, and drill progress keeps the latest review. Needs a token once on each device.'),
        field('GitHub token', ghToken, h('span', {}, 'Create a fine-grained token at ', h('a', { href: 'https://github.com/settings/personal-access-tokens/new', target: '_blank', rel: 'noopener' }, 'github.com/settings/personal-access-tokens'), ' with only Account permissions › Gists: Read and write, and paste it on each device. It stays on the device. A secret gist is unlisted, not encrypted: anyone with its address can read it.')),
        h('label', { class: 'small check' }, auto, ' Sync by itself when the app opens and after you practise'),
        gh.token ? '' : h('div', { class: 'btnrow' }, syncBtn, syncStatus)),
      h('div', { class: 'card' }, h('h2', {}, 'Repertoire files'),
        h('p', { class: 'muted' }, 'Reload the bundled chapters of your openings, plans and starter library. Bundled chapters you edited are kept as "(my edits)" copies; your own chapters, drill progress and games are kept.'),
        h('button', { class: 'btn', onclick: async () => { await seedIfNeeded(true); await syncSrsFromChapters(); invalidateLocalExplorer(); toast('Bundled files reloaded'); } }, 'Reload bundled files'),
        h('button', { class: 'btn danger', onclick: async () => { if (confirm('Erase all data on this device?')) { await wipeAll(); location.reload(); } } }, 'Erase all data')),
    ]),
      h('p', { class: 'muted small pad' }, `Version ${typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev'}`, h('br'),
        'Off Book · offline-first · Stockfish 19 (GPL-3.0) via stockfish.js · board by chessground (GPL-3.0) · moves by chess.js · opening names: Lichess chess-openings (CC0)'),
    );
  }
  render();
  return { destroy() { drawing++; } };
}
