# Off Book

An offline-first chess study app for phone and desktop: your opening repertoire, plans, spaced-repetition drills, Chess.com game review, a grandmaster library, and Stockfish 19, all working with no connection once installed.

## What's inside

| Tab | What it does |
| --- | --- |
| Today | **Your training for today**, opened with one clear next step and one button. Under it, the day's steps as a row of signs (reviews, one new line, a fundamentals lesson until the course is done, puzzles, visualization) and the days of this week. Everything else is one line each: a checkpoint when one is ready, your games of the week and what to do next with them (play, review, practise the mistakes), correspondence games waiting for your move, and your plan. **My plan** shows the whole plan and your openings with all their lines, sets how much time a training day takes, and measures whether it works. See **The training plan** below. **Practice games** (`src/practice.js`, `src/views/practice.js`): play one of your openings against the app. The opponent answers from your chapters, sometimes leaves them, then plays on with a weakened engine at one of three strengths. The coach speaks up when you leave your lines or make a big mistake. Finished games are saved in My Games for review, but are kept out of "Where I go wrong" and your opening statistics. |
| Openings | The **Opening Map**: every opening grouped as 1.e4 e5 / 1.e4 other / 1.d4 d5 / 1.d4 Nf6 / flank, with **My openings** on top: the ones you starred. Each section page gathers your chapters, plans, model games, fundamentals, library and Chess.com games for that opening, with Explore and Drill buttons. Content is placed on the map automatically by its moves. Also lists by set: White, Black, Ideas (plans and annotated games), Main lines (of the common openings). Chapter editing: marks, judgements, notes, arrows (right-drag or ✏ Draw), promote, main line, delete, undo. **Free board** with position setup, FEN/PGN paste and Save to chapter. See [docs/REPERTOIRE.md](docs/REPERTOIRE.md). |
| Drill | Reviews and new lines (see **Lessons** below), **Practise your lines** for lines that are not due yet, work on one opening, colour or chapter under **One opening**, your **trouble spots** one position at a time, **Puzzles**, and **Play through a chapter**, which goes through every line of one chapter. |
| My Games | Syncs your Chess.com games, finds where each game left your repertoire (you or your opponent), and opens it in the **game review**. **Learn from my mistakes** reviews your latest games in one go and turns the biggest mistakes in each into positions to solve, repeated like the drills (`src/mistakes.js`). **Where I go wrong** ranks the positions to fix and the positions where your prep runs out. |
| Library | **Masters** and **Club** games with search, each opening in the game review. Import any PGN collection into either list; add club games from Lichess by game link, or by username (the player's latest 20 games) where Lichess allows it. A game can be moved between the lists from its ⋯ menu. |
| Settings (⚙) | Chess.com username, engine choice, depth, backup export/import. |

## Game review

Your games, master games and club games share one review screen. **Analyze game** runs Stockfish 19 over every position, then shows a graph of White's winning chances, marks inaccuracies, mistakes and blunders with an explanation and the better move, and lets you step through the key moments. The screen also marks where the game left your repertoire. In your own games the review is written from your side; in master and club games it covers both players, and the repertoire check uses whichever of your two repertoires the game follows longest. Reviews are saved with the game and work offline.

## Branches: how the openings connect

**Branches**, on the free board (Openings > Free board, or **Explore** anywhere) and in every chapter, draws the roads from the position on the board:

- Each move is a branch with the opening it leads to and the moves that matter after it. The road is thicker the more often masters play the move. Tap a branch, or a move behind it, to go there.
- Moves you play in your own lines have the colour of the arrows, with how many of those lines you have learned.
- **⇄** marks a move that transposes: it reaches another opening, which is usually entered by other moves. **Transpositions further on** lists the ones up to four moves away, and **Other move orders that lead here** the other ways into the position.
- The names at the top are the way here; tap one to go back to it. **Arrows** shows the branches on the board.

In **All openings**, the moves under *Masters play* say the same: the line they start, or the opening they cross into.

It works offline from `public/data/branches.json`: every position of the tables, named lines and lessons and the masters' moves around them, each with its usual move order. Every other legal move between two of these positions is a transposition, left out if it costs more than 0.8 of a pawn. Rebuild it with `node scripts/build-branches.mjs` (half a minute) after changing any of those files; a test fails when a line is missing. `src/branches.js` works out what to show, `src/branchPanel.js` shows it.

## Your lines on an opening's page

Tap an opening on the Openings map: **Your lines as White** (or Black) shows the lines you have in it as text. A row is a stretch of moves without a choice, with the move you meet and your answer in bold.

- Tap a row to see where it splits, with the notes of the lessons on its moves; tap it again to close it. The number says how many lines go that way, ✓ that you have learned them all. *Open all* shows everything at once.
- An open row leads to its lesson, to the free board and to a test from there. **⇄** goes to the row that reaches the same position by other moves.
- **Test my memory** asks for your lines without showing them, eight questions at a time: which moves can they play here and what do you answer, or how a line goes on. Say the answer, then look; there is no board unless you ask for it. What you missed comes once more at the end and first next time; what you knew comes back after 1, 3, 7, 16, 35 and 90 days. It asks about the lines you have learned, or about all of them. On the Openings page it covers everything you play as White or as Black.

`src/lineTree.js` builds the tree and picks the questions, `src/views/lines.js` shows the rows and `src/views/recall.js` asks. The answers are the setting `mapRecall`, which follows you between devices.

## Opening explorer

The **Book** button on any board shows what is played from the current position, how often, and how it scores. A ✓ marks moves already in the chapter; tap a move to play it.

| Source | Needs | Offline |
| --- | --- | --- |
| Masters | Nothing | Positions you've looked at are saved (30 days, then refreshed when online) |
| Lichess | A free Lichess account and a personal API token, pasted into Settings > Opening explorer. Filter by time control and rating there. | Saved for 7 days |
| Library | Your imported games | Always |
| My games | Your synced Chess.com games | Always |

**Find gaps** (on a repertoire chapter, or **Find gaps (all White/Black)** in the chapter list) asks the selected source about every position in the chapter where your opponent is to move. It lists the popular replies that no chapter of that colour covers, ranked by how often you'd meet them, and estimates how many games stay inside your repertoire. The first run sends one request per position (a whole colour is about 190); when Lichess starts limiting requests the run waits a minute and carries on. Later runs use the saved answers. While **Book** is on, the move list shows how often each opponent move is played, from saved answers. The Lichess token stays on the device and is left out of backups.

Opening names come from the [Lichess chess-openings](https://github.com/lichess-org/chess-openings) dataset (CC0). To refresh it, download `a.tsv` … `e.tsv` from there into a folder and run `node scripts/build-openings.mjs <folder>`.

## All openings (the opening book)

**Openings > All openings** sets every opening out in chess notation the way printed opening manuals do. **Main openings** shows the fundamental ones as cards, with their main line and key positions; **Every opening** lists all the tables; the search finds any of the named lines by name, ECO code or moves.

An opening's page has:

- **Key positions**: the few positions to know, each with a caption and arrows.
- **The table**: one column per line, one row per move, and at the foot who stands better (+− ± ⩲ = ⩱ ∓ −+, also in words). Tap any move to see it on the board with its verdict and the name of the line.
- **Masters play**: under the board, the moves masters choose from the position shown, how often, and who stands better after each. Tap one to follow it, also away from the table.
- **The idea of each line, with real games** that were played in it: up to two for each line, from before and since 2000. Tap a game to play through it from the point where it leaves the table.
- **Every named line** of the opening.

On a phone the board sits above the table (tap it to enlarge it); on a computer it sits beside it, with the list of openings on the left. Left and right arrows step through a line, up and down change line. **Explore** opens the position on the free board.

It all works offline from three files, built by the scripts in `scripts/book/` in this order:

| File | Built by | From |
| --- | --- | --- |
| `public/data/book.json` | `build-book.mjs` | The table lines, names and ideas in `lines.txt` (drafted from the moves masters play most by `draft-lines.mjs`, then edited by hand), the key positions in `keys.txt`, the named lines of the Lichess dataset, and Stockfish 19's verdict on every position |
| `public/data/book-tree.json` | `build-tree.mjs` | The Lichess masters database for every position in the tables and the popular ones beyond them, with Stockfish 19's verdict on each move |
| `public/data/book-games.json` | `build-games.mjs` | Games from the Lichess masters database that follow a line past the point where it parts from the others |

Stockfish searches 200,000 positions for each verdict, a million where a line's verdict is close to the boundary between two signs, and 100,000 for a move that leaves the tables. The openings and their order are in `src/bookChapters.js`; `src/book.js` lays out the tables, `src/bookTree.js` reads the masters' moves and `src/views/book.js` shows it all.

## Lessons: whole lines in one sitting

A lesson teaches one line of an opening from the first move to a position you can play from (`src/views/line.js`):

1. **Where it leads**: the final position and the plan.
2. **Each move with its reason**, played by you on the board. The explanations stay (`src/noteFeed.js`): each new one goes below the others, you scroll up to read an earlier one again, and while you read there nothing moves. After every handful of new moves (six at most) you go on, when you are ready, to play them again without the explanations. Moves you know from another line are played out quickly.
3. **The whole line from memory**, with a hint if you need one. Where your repertoire has two answers, playing the one from another line is no mistake: you are told so, and look for this line's move yourself. Stockfish explains why a wrong move is wrong, and moves you missed come back at the end.
4. **Line learned**: who stands better, what to do next, and a real master game that followed the line, to step through.

Every position is still a drill card with its own review date (`src/srs.js`), but reviews are played as whole lines from memory (`src/course.js`). A line counts as learned once each of its positions is, so progress made in single positions counts too.

A session of reviews holds about as many moves as your training day (`SIZES` in `src/plan.js`). Its last screen says how much is still due and offers **Keep reviewing**. Once nothing is due, Review goes on with the lines that are not *solid* yet, five at a time, the ones you know least first (`learnedLines` in `src/course.js`): a line is solid once each of its moves was right in three due reviews in a row. **Practise your lines** on the Drill page does the same for every line you have learned, or those of one opening. Before a move is due, a right answer leaves the review date as it was, a miss brings the move back sooner.

The lines come from two files: `public/data/guides.pgn` and `public/data/lines.pgn` (same format, one game per line, with `[Section]`, `[Line]`, `[Group]` and `[Summary]`). After changing either, run `node scripts/build-course.mjs`. It writes `public/data/course.json` with Stockfish's verdict on every position and a game from the Lichess masters database for each line, and lists any move of yours that has no explanation. Lines whose moves did not change keep their verdicts, so a change to the texts alone takes a second. Every note on a move of yours has to say why the move is good, also after the review has left out the sentences that name coming moves (a test checks what is left). A test fails while the file is out of date. Moves that only your own chapters have become lines too, under "From your chapters".

## The training plan

What the app teaches and what one person learns are kept apart:

- **The catalogue** is the same for everyone: the openings (`src/path.js`), their lines (`public/data/course.json`), chapters (`public/data/*.pgn`), and the plans (`src/plans.js`): the ready-made *whole course*, and one built from any openings someone picks.
- **Your training** is your own data, the setting `training` (`src/training.js`): the whole course, or the openings you picked. It is in backups and device sync. A new player picks on the first screen (`src/views/start.js`), one opening for each situation (`src/starters.js`, where a new course becomes an option) or any of them one by one, and gets the chapters of those openings only; more can be added under **My plan**.
- Someone who used the app before there was a choice keeps the whole course, in the same order, with every chapter and card untouched. When two devices meet, the whole course wins over picked openings, and picked openings add up, so nothing learned is ever dropped (`test/training.test.js`).
- **Another choice for the same situation** (`optional` in `src/path.js`): the London System, the Caro-Kann and the Queen's Gambit Declined. The whole course has an opening for those situations already, so it leaves these out; whoever is on it can still add one, which puts a stage "Openings you added" in front (`openings` beside the plan in the setting `training`). Their chapters are in `public/data/choices_white.pgn` and `choices_black.pgn`, apart from the whole course's repertoire, because they answer the same moves differently. Until you have chapters of an opening its lines are shown whole, also where your own repertoire plays something else.

`src/plan.js` turns the plan into what the Today page shows.

- **Stages** (of the whole course, in `src/plans.js`): lines are not learned opening by opening, but in stages: fundamentals (the Italian and one answer to everything else you meet often), common Italian lines, the trap lines (Evans, Fried Liver, Dubov's Gambit), one answer to each of the other openings, the common replies in all of them (the 'Main lines' group), the tricks and early mistakes, and depth. A new line belongs to the first stage that names its opening (or guide) and group. The order follows how often each opening came up in about 9,000 club games.
- **New lines wait for reviews**: a day has one new line, and none while more moves are due than one session holds. Without that limit the reviews pile up faster than anyone can do them.
- **Finished reviews stay finished**: moves fall due at any hour, so the day's reviews are written down once done, and what falls due later waits for tomorrow (`daySoFar` in `src/nextStep.js`).
- **Sizes** (`SIZES`): how many reviews, puzzles and weekly games a 15, 25 or 40 minute day holds.
- **Games**: rapid and classical games count for the week, blitz and bullet do not. Correspondence games are reviewed once they are over. While they run, `src/ongoing.js` only counts them and links to them: the app never analyses a game in progress.
- **Checkpoints** (`src/checkpoints.js`): the last full week (Monday to Sunday) and month next to the ones before, with at most two things to change. A new one shows on Today until it is opened; both are always on My plan.
- What you did is kept day by day in the setting `planLog`, which syncs between devices.

## Puzzles

`src/puzzles.js` picks them, `src/views/puzzles.js` shows them. Each set follows your puzzle rating, takes half its puzzles from games that began with your openings, seen from the side you play, and mixes the ideas. After a wrong try, `src/puzzleWhy.js` says what the move leads to and what the right one achieves (a checkmate, a rook), without naming it. A missed puzzle comes back on the drills' schedule until you have solved it three times.

The puzzles are in `public/data/puzzles.json`, from the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0). To renew them: `node scripts/build-puzzles.mjs --fetch`, then `node scripts/build-puzzles.mjs`.

## Visualization

Training for playing without seeing the board, three or four minutes a day (`src/vision.js`, `src/views/vision.js`). It is a step of the day on Today, can be switched off on its own page (Drill > **Visualization**), and each exercise there can also be done by itself.

- **Light or dark?**: the colour of a square, later also whether two squares share a diagonal, with no board at all.
- **Follow the moves**: the moves of one of your openings, one at a time (or read aloud), then questions about where the pieces are. In a line you have learned you also play your next move on the empty board.
- **Remember the position**: part of a real position from your openings, to rebuild from memory.
- **Piece routes**: a knight or bishop across an empty board, later past an enemy piece.
- **Blindfold game**: a practice game with the pieces hidden. **Peek** shows them for two seconds and is counted.

The question always stands above the board: nothing pops up over it. Under the board it says who is at the bottom (an empty board looks the same from both sides), and tapping the right square of a turned board is no mistake: you get another try. There is no running clock, because it invites guessing. **Light or dark?** gives your time per answer at the end. Finding named squares fast is left to Chess.com's Vision game.

A daily set is one warm-up (square colours and piece routes take turns), two openings to follow and one position to remember. Three clean rounds in a row go up a level, two misses in a row go back one, which settles where about three rounds in four succeed.

Why these: training improves what is trained and little else ([Gobet and Sala 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9903001/)), so most of the time goes to following real moves, the thing a blindfold game consists of. Blindfold players remember the parts of a position that matter far better than the rest ([Saariluoma and Kalakoski 1998](https://pubmed.ncbi.nlm.nih.gov/9640433/)), so the positions come from real openings and are never random. An unchanging board in view does no harm, changing pictures do ([Campitelli and Gobet 2005](https://core.ac.uk/download/333506.pdf)), so the board stays empty or covered while you work. No study says how many rounds a day are best. What is known is that practice spread over days beats the same amount at once ([Donovan and Radosevich 1999](https://www.gwern.net/docs/spaced-repetition/1999-donovan.pdf)), so the set is short enough to do every day and the basics rotate. The order, from square colours to routes to moves to whole games, is the one coaches use; no study has compared orders.

## Opening guides

Chess terms in guides, lessons and drills are underlined: tap one to see what it means (`src/glossary.js`).

**Openings > Guides** walks through an opening move by move: each move is explained, arrows show the idea, and key positions are marked with a ★. Available for the **Italian Game** (as White and as Black), the **Evans Gambit**, the **Fried Liver**, **Dubov's Gambit**, the **King's Indian**, the **London** and other quiet 1.d4 systems (as Black), your White answers to the **Sicilian**, **French**, **Caro-Kann** and **Scandinavian**, your Black answers to the **Ruy Lopez** and to the **Scotch and Four Knights**, and three other repertoires: the **London System** as White, and the **Caro-Kann** and the **Queen's Gambit Declined** as Black. Step with Next, the arrow keys or by playing the moves on the board; where the guide covers another move, tap or play it to switch to that line. **Learn the lines** (or **Learn this line**) opens the lesson on them: moves your repertoire lacks are added in a chapter named after the guide, and a line stops where your repertoire plays something else. The same walkthroughs are linked from the openings on the Map.

**My openings** are shortcuts (`src/favorites.js`, `src/views/favorites.js`): a star on the Map, on a section page or on a table adds one, and Edit sorts them and takes them off. They are the synced setting `focusSections`; without it they come from your plan. A star never changes the plan or any progress. It asks whether to learn the opening too when its lessons are not in your plan.

**Which side you play** is a white or a black label, the same in every theme, on guides, the openings you follow, section pages, the main openings in the tables and My plan (`src/side.js`). Guides and plans are grouped by it, the Map and the Guides can show one side only, and boards are turned to it. A section's side comes from your chapters in it, or else from its guides.

The lines are in `public/data/guides.pgn`, one game per line, with `[%key Title]` marking a key position and `[Drill "no"]` marking a line that is for reading only: it shows a mistake by the side you play, or another system than the one the lessons teach. `src/guides.js` explains the format and lists the guides; `src/views/guide.js` shows them.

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

The bridge listens only on `127.0.0.1` and accepts only this app, so other websites cannot use your engine. If you publish the app at another address, add `--origin https://<your-username>.github.io`. If it isn't running, the app falls back to the built-in engine automatically. Chrome, Edge and Firefox allow an HTTPS page to talk to `ws://localhost`; Safari may block it, so use Chrome or Edge on desktop for the bridge.

## Deploy (free, about 5 minutes) with GitHub Pages

The app is a static site. It must be served over HTTPS for offline mode to work.

1. Create a new GitHub repository (e.g. `off-book`) and push this folder to it.
2. In the repo: **Settings > Pages > Source: GitHub Actions**.
3. The included workflow (`.github/workflows/pipeline.yml`) tests, builds and publishes every push to `main`, then checks that the live address serves the new version. Your app will be at `https://<your-username>.github.io/off-book/`.

Alternative without Git: run `npm install && npm run build`, then drag the `dist/` folder onto https://app.netlify.com/drop.

The full 94 MB engine file is under GitHub's 100 MB per-file limit (GitHub will warn about files over 50 MB; that's expected).

## Install on your devices

- **iPhone/iPad:** open the URL in Safari > Share > **Add to Home Screen**. Open it once while online, wait for "Ready to work offline", and it works in airplane mode.
- **Android:** open in Chrome > menu > **Install app**.
- **Desktop:** open in Chrome or Edge > install icon in the address bar.

Before a trip: open the app online once (to pick up updates), tap **Sync games**, and, if you want it, download the full engine.

## Moving data between devices

Each device keeps its own local database. With a GitHub token saved in Settings > **Sync between devices** on each device, they keep each other up to date: when the app opens, every few minutes, and after you practise. Without one, Settings > **Export backup** produces one JSON file (chapters, edits, drill progress, games, settings); **Import backup** on the other device merges it and keeps whatever is newer. Chess.com games can simply be re-synced on each device.

## Privacy and sharing

The app has no accounts and no server of its own. Everyone who opens the link gets their own empty copy, picks what to learn, and their progress and games stay in their browser unless they turn on device sync, which stores them in a secret (unlisted, not encrypted) gist in their own GitHub account. Saved tokens never go into a backup, and are never taken from one.

The published page carries a Content-Security-Policy, set in `vite.config.js`: the browser refuses code that is not part of the app, and connections to any address not on the list. When the app needs a new outside service, add it there.

## Bring your own lines

On the first screen, in My plan, and in the ⋯ menu of the White and Black chapters. Paste moves or a link to a
Lichess study (`lichess.org/study/…`, all of it or one chapter), or choose a PGN file (`src/views/import.js`, `src/importLines.js`).

- What was found is shown first: pick the chapters and the side you play. Empty chapters and other kinds of chess are left
  out, whole games are not picked unless you do, and it says where a move is not legal or differs from what you play now.
- Each becomes a chapter with an id that starts with `x-`, so it never replaces one of the app's or one you wrote.
  Importing the same study again updates it.
- Every line is a lesson, with the file's comments and arrows. They form the plan's first stage, "Your own lines", and a new
  player can start with them alone. Your own variations marked `?` or `??` are left out: a card takes every move in a chapter as right.
- Lichess is asked without your token, so a private study has to be made public or exported as PGN.

## Report a problem

"Report a problem" in Settings opens a short form (`src/report.js`). What someone writes goes together with the page they came from, its text and position, the last board they saw and the app's version, all of it shown first. There is no server yet, so the report opens as a ready-written GitHub issue that the person sends, or is copied. Issues are public: names, games and settings are never included. Once the app has accounts, only `issueLink` has to change.

## Sounds and feedback

`src/feel.js` answers what you do: sounds (made in the browser, no files; Settings > **Sound** turns them off), a pulse on the square you played to, a count of right answers in a row, the score ring and week strip at the end of a session, and pages that slide in. Nothing moves when the device asks for reduced motion.

## Moving while the other side moves

Boards where the app moves too (lessons, drills, puzzles, challenges, exams, practice games, your mistakes) are made by `playBoard` in `src/playBoard.js`. Your pieces are never frozen there: a move made early is a pre-move, played as soon as it is your turn if the position allows it and dropped if not. It also cuts short the pause it was made in. A pre-move that is played counts as your answer. A new screen of this kind should use `board.show` (with `onMove` on your turn, `wait` on theirs) and `board.pause` for what comes next, not its own timers.

Every board, moving or not, is made with `Chessground` from `src/chessboard.js`, never from the library directly: that file repairs a fault of the library that left the last position's marks on a board that was turned round.

Safari draws a board with slivers along its edges, and marks beside their squares, unless each square is a whole number of CSS pixels and the board starts on one. `src/chessboard.js` (place) and `cg-container` in `src/style.css` (size, corners) see to both, so give a board its size through the box around it only. Whatever lies over a board (the cover of the visualization exercises, the ring on a square) takes its place from `--board-x`, `--board-y` and `--board-size`, never from that box, and a board under a cover is not drawn. `browser-tests/boards.js` looks for these flaws in the drawn pixels: in every theme and at every size (`boards.spec.js`), and at each stop of the layout checks in Safari's engine. A new screen with a board is covered once it has a stop in `layout.spec.js`.

## One flow, and challenges

Each finished step of the day offers the next one (`src/nextStep.js`), so a session runs from reviews to puzzles without going back to Today. The Drill page has two challenges on lines you know (`src/challenge.js`): **Perfect run** ends at the first mistake, **Beat the clock** gives a minute that grows with every finished line. Mistakes there come back sooner in reviews; the best scores are synced.

## The ladder

Games against the computer (`src/ladder.js`, `src/views/ladder.js`; played in `src/views/practice.js`). The first opponent is rated 500. A win opens the next one, 100 higher, up to 2500; a loss or a draw changes nothing, and you can play anyone you have beaten again. Colours change every game. There are no hints, no taking back and no coach. The opponent plays from your own lines at first and leaves them now and then.

During a ladder or practice game you see the pieces taken, can step back through the moves (buttons, arrow keys, or a tap on a move), and can open the **analysis board**: try moves for both sides, then go back to the game, which has not changed. It never shows the engine's opinion, so a ladder win stays yours; Stockfish comes in afterwards, under Review. The game goes on underneath, and a move of the opponent is announced there. A blindfold game has none of this until it is over. The rules are in `src/gameTools.js`, the screen in `src/views/practice.js`.

How strong a rating is comes from real games. We took about 4,000 positions from Lichess arenas, by players rated 600 to 2300, let Stockfish judge every legal move, and fitted a model of which move a player of a rating picks: the more a move loses the less likely, taking back and taking more likely. It gives the same average loss and share of big mistakes as the players at each rating. Lichess ratings were taken to be some 270 points above Chess.com's. To check an opponent, let it play Stockfish limited to a rating, or another opponent: `node scripts/measure-ladder.mjs 1000 sf1320 60`. In runs of about 20 games, opponents 200 points apart scored 74 to 77% (76% expected). Against Stockfish at 1320, 800 scored 14%, 1000 18% and 1500 between 50 and 74%. So take the numbers as right to within a hundred or two.

## Experience, goals and achievements

The Progress page (from Today or Drill; `src/views/progress.js`) has four parts. Nothing here is a saved total: all of it is worked out from the logs the app keeps, as dated records of what was done (`records` in `src/rewards.js`). So earlier work counts, and two devices never count a day twice.

- **Week.** Experience (XP) for everything you do, with ranks from Pawn 1 to King (`src/rewards.js` has what each thing is worth). Three goals a week (`src/goals.js`), the same on all your devices. And your own weeks as a league table: this week against your best ones. A table with other players needs accounts and a server.
- **Openings.** Exams (`src/exams.js`, `src/views/exam.js`): each opening has a badge with three levels, *Passed* (3 lines), *Held* (5 lines, a week later) and *Mastered* (8 lines, a month after that), or all the lines of an opening with fewer. An exam asks each position once, without hints, arrows or line names. One miss in ten moves is allowed, and there is one try a day. Missed moves come back in your reviews. A level is never taken away.
- **Achievements** (`src/milestones.js`), in four groups: work put in (puzzles up to 10,000, reviews, lines, days, full weeks), games against the computer, what you can do from memory, and one-off feats.
- **Rewards** (`src/unlocks.js`): board colours, pieces and move sounds, for ranks, exams and ladder wins. They work in every theme and stay on the device (`src/look.js`). Every theme's own board and pieces are free.

A streak forgives one day off in seven.

Why: effort rises as a goal comes near, and people who speed up towards a reward come back sooner ([Kivetz, Urminsky and Zheng 2006](https://business.columbia.edu/faculty/research/goal-gradient-hypothesis-resurrected-purchase-acceleration-illusionary-goal)), hence marks that start close together and goals that end on Sunday. Badges for skill did better than badges for participation in a small study ([Abramovich, Schunn and Higashi 2013](https://www.lrdc.pitt.edu/Schunn/papers/Abramovich-Schunn-Higashi.pdf)), so exams and ladder wins are worth the most. Rewards promised for taking part can lower people's own interest ([Deci, Koestner and Ryan 2001](https://www.selfdeterminationtheory.org/SDT/documents/2001_DeciKoestnerRyan.pdf)), so they never decide what you train: the plan does. Recall in three spaced sessions gave 68% retention after a week, against 26% for three recalls in one ([Rawson and Dunlosky 2022](https://journals.sagepub.com/doi/full/10.1177/09637214221100484)); and broken streaks put people off, less so when they can be repaired ([study](https://www.colorado.edu/business/faculty-research/2023/04/19/or-track-how-broken-streaks-affect-consumer-decisions)). The amounts are our own choice.

## Themes

Settings (top right) > **Theme** has eleven looks: Block party (the default), Corner café, Light trail, Handheld, Punk poster, Sunset glow, Pixel arcade, Candy blocks, Transit map, Zen garden and Classic. The choice stays on the device and is not synced.

Pieces: `src/themes/pieceSets.js` holds two sets drawn for this app, one with bold outlines on a flat base (Block party, Light trail, Punk poster, Candy blocks, Transit map) and one rounded with a shaded side (Corner café, Sunset glow, Zen garden). Handheld and Pixel arcade have pixel pieces (`pixelPieces.js`), and Classic keeps the usual ones of chessground.

No characters: the app is for all ages, so pieces have no faces, arms or legs, and the picture on Today is a real board with the position you train next. The scene behind Light trail comes from `scripts/draw-grid.py`; `node scripts/draw-scenes.mjs` paints it again, tall for a phone and wide for a computer. The signs of the steps are in `src/art/index.js`.

On the board, `--sq-last`, `--sq-sel` and `--ar-r` colour the last move, the chosen square and a check; the dots of possible moves come from `--sq-text`. Keep `--sq-last` nearly solid, or it turns muddy on dark squares. Anything else that shows a piece uses `pieceButton` or `pieceImage` from `src/themes/index.js`, never a chess letter of the font.

To add one: copy a file in `src/themes/`, change its colours, lettering and shapes, and add it to `src/themes/index.js` (name, piece colours) and `src/themes/ids.js`. The tests then check that it sets every colour, that its text can be read, and that nothing overlaps on a phone.

## Updating your repertoire

How the content is organized, and why: [docs/REPERTOIRE.md](docs/REPERTOIRE.md). `node scripts/qa-lines.mjs file.pgn` checks lines against the Lichess masters database.

`node scripts/audit-moves.mjs` checks every move the app teaches you to play: `engine` asks Stockfish what each one gives away against its own first choice (run it again with more nodes, such as `engine 1500000`, to look harder at the doubtful ones), `masters` counts how often masters play it, and `report` lists the moves to look at. A move is replaced when it gives away about half a pawn or more and the better move is one you can explain, unless you are winning either way or it is the move masters play. When a move of yours is replaced, the drill card starts over (`src/srs.js`), and `src/retired.js` lists the old moves for the chapters that lessons made.


Edit in the app (Save changes), build lines on the free board and use **Save to chapter…**, start one with **New chapter**, or import a PGN into any set (Openings > Import PGN). Chapters are matched by their `Event` name, so re-importing a chapter with the same name replaces it. This includes the bundled chapters. Any chapter can be deleted; Settings > **Reload bundled files** restores the bundled ones. `[Orientation "black"]` marks a Black chapter. Arrows and squares are stored as `[%cal …]` / `[%csl …]` in comments, the same as Lichess and ChessBase, so they survive export and import.

## Develop

`.github/checks.sh` lists what must pass: both kinds of tests and the build. The [pipeline shared by all projects](https://github.com/834570n/pipeline) (called from `.github/workflows/pipeline.yml`) runs it on every pull request, and again before a deploy unless the same code already passed in its pull request. That is the case when the branch held all of `main` when it was merged, so merge `main` into a branch first. It also refuses saved passwords or keys in the code. Run `bash -ex .github/checks.sh` here before pushing: every failed run on GitHub sends an email. On GitHub the browser tests stop after 8 failures. A browser test that fails there is tried once more. If it passes the second time, the run passes and lists it as flaky: find out why and fix it before you merge.

To go back to an earlier version: open its run under **Actions > Pipeline** and choose **Re-run all jobs** (possible for 30 days). For anything older, revert the change in a pull request.

```
npm install
npm run dev       # local dev server
npm run build     # production build in dist/
npm run preview   # serve dist/ locally (offline mode works on localhost)
npm test          # unit tests (Vitest)
npm run test:browser  # the main paths in a real browser (Playwright), against dist/
                      # and the layout of every screen on several phones (LAYOUT_SHOTS=folder saves pictures),
                      # then every theme (THEME=neon runs the layout checks in one theme)
```

Code map: `src/openingMap.js` (the Opening Map sections), `src/sectionIndex.js` (what is in each section), `src/pgn.js` (PGN parser/serializer with variations), `src/engine.js` (UCI engine service: lite/full/bridge), `src/srs.js` (spaced repetition), `src/path.js` (the learning path behind the Today page), `src/course.js` (the lines the lessons teach), `src/plan.js` (the training plan), `src/puzzles.js` (puzzles), `src/vision.js` (visualization), `src/lineRun.js` (the order of a line lesson), `src/session.js` (order of a drill over single positions), `src/guideDrills.js` (the guides' notes), `src/explorer.js` + `src/explorerPanel.js` (opening explorer), `src/gaps.js` (gap finder), `src/openings.js` (opening names), `src/branches.js` + `src/branchPanel.js` (branches and transpositions), `src/chesscom.js` (sync, deviation finder, engine pass), `src/review.js` (key moments and explanations), `src/gameReview.js` (review screen for all games), `src/repertoire.js` (seeding, FEN index), `src/board.js` (study board), `src/views/*` (tabs).

## Licenses

Stockfish (GPL-3.0) via stockfish.js; chessground (GPL-3.0); chess.js (BSD-2). This app is therefore GPL-3.0. Keep `public/engine/STOCKFISH-LICENSE.txt` with any copy you distribute.
