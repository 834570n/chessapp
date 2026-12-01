# Chess Study

An offline-first chess study app for phone and desktop: your opening repertoire, plans, spaced-repetition drills, Chess.com game review, a grandmaster library, and Stockfish 19, all working with no connection once installed.

## What's inside

| Tab | What it does |
| --- | --- |
| Study | Repertoire (White, Black) and Plans chapters. Board with move tree, variations and notes. Play any move to explore; **Save line to chapter** keeps it. **Free board** for open analysis. |
| Drill | Spaced repetition over every repertoire position where it's your move (487 positions from the bundled files). **Lesson mode** plays through every line of one chapter. |
| My Games | Syncs your Chess.com games, finds where each game left your repertoire (you or your opponent), and runs a Stockfish 19 pass over your moves. **Where I go wrong** ranks the positions to fix and the positions where your prep runs out. |
| Library | Grandmaster games with search. Starter set: Immortal Game, Evergreen Game, Opera Game, Kasparov–Anand 1995. Import any PGN collection. |
| Settings | Chess.com username, engine choice, depth, backup export/import. |

## Engines

| Option | Size | Where it runs | Notes |
| --- | --- | --- | --- |
| Stockfish 19 lite (default) | 1.8 MB | In the app, offline, all devices | Smaller network, a bit weaker; still far stronger than any human |
| Stockfish 19 full | 94 MB, downloaded once | In the app, offline, all devices | Full network. Settings > Engine; downloads and caches for offline |
| Native Stockfish 19 (bridge) | Your install | Desktop only | Full speed and threads. See below |

### Desktop bridge (optional)

1. Download Stockfish 19 for your OS from https://stockfishchess.org/download/
2. `pip install websockets`
3. `python bridge/sf_bridge.py --engine /path/to/stockfish --threads 8 --hash 1024`
4. In the app: Settings > Engine > *Native Stockfish 19 on this desktop* > **Test engine**.

The bridge listens only on `127.0.0.1`. If it isn't running, the app falls back to the built-in engine automatically. Chrome, Edge and Firefox allow an HTTPS page to talk to `ws://localhost`; Safari may block it, so use Chrome or Edge on desktop for the bridge.

## Deploy (free, about 5 minutes) with GitHub Pages

The app is a static site. It must be served over HTTPS for offline mode to work.

1. Create a new GitHub repository (e.g. `chess-study`) and push this folder to it.
2. In the repo: **Settings > Pages > Source: GitHub Actions**.
3. The included workflow (`.github/workflows/deploy.yml`) builds and publishes on every push. Your app will be at `https://<your-username>.github.io/chess-study/`.

Alternative without Git: run `npm install && npm run build`, then drag the `dist/` folder onto https://app.netlify.com/drop.

The full 94 MB engine file is under GitHub's 100 MB per-file limit (GitHub will warn about files over 50 MB; that's expected).

## Install on your devices

- **iPhone/iPad:** open the URL in Safari > Share > **Add to Home Screen**. Open it once while online, wait for "Ready to work offline", and it works in airplane mode.
- **Android:** open in Chrome > menu > **Install app**.
- **Desktop:** open in Chrome or Edge > install icon in the address bar.

Before a trip: open the app online once (to pick up updates), tap **Sync games**, and, if you want it, download the full engine.

## Moving data between devices

Each device keeps its own local database. Settings > **Export backup** produces one JSON file (chapters, edits, drill progress, games, settings); **Import backup** on the other device merges it. Chess.com games can simply be re-synced on each device.

## Updating your repertoire

Edit in the app (Save line to chapter), or import a PGN into any set (Study > Import PGN). Chapters are matched by their `Event` name, so re-importing a chapter with the same name replaces it. This includes the bundled chapters. Any chapter can be deleted; Settings > **Reload bundled files** restores the bundled ones. `[Orientation "black"]` marks a Black chapter.

## Develop

```
npm install
npm run dev       # local dev server
npm run build     # production build in dist/
npm run preview   # serve dist/ locally (offline mode works on localhost)
npm test          # unit tests (Vitest); also run before every deploy
```

Code map: `src/pgn.js` (PGN parser/serializer with variations), `src/engine.js` (UCI engine service: lite/full/bridge), `src/srs.js` (spaced repetition), `src/chesscom.js` (sync, deviation finder, engine review), `src/repertoire.js` (seeding, FEN index), `src/board.js` (study board), `src/views/*` (tabs).

## Licenses

Stockfish (GPL-3.0) via stockfish.js; chessground (GPL-3.0); chess.js (BSD-2). This app is therefore GPL-3.0. Keep `public/engine/STOCKFISH-LICENSE.txt` with any copy you distribute.
