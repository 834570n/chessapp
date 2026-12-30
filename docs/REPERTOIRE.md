# How the repertoire is organized

Goals: master the **Evans Gambit** as White and the **King's Indian Defence** as Black, know the
fundamentals of every common opening, and keep growing the collection with grandmaster games and
your own games without it turning into a heap.

## What was wrong with version 1

- **The Black focus was missing.** Against 1.d4 the Black repertoire only covered systems *without*
  c4 (London, Jobava, Barry, Trompowsky, Torre, Colle). The King's Indian itself
  (1.d4 Nf6 2.c4 g6 3.Nc3 Bg7 4.e4 d6) was nowhere, nor any answer to 1.c4 or 1.Nf3. The gap
  finder showed 1.d4 Nf6 2.c4 alone is about 26% of master games.
- **Codes instead of openings.** W1…W7, B1…B9, P1…P8 said nothing about the opening, and the
  order was arbitrary.
- **Mixed chapters.** W3 held Petrov, Philidor, Latvian and Elephant; B4 held Vienna, King's
  Gambit, Bishop's Opening, Center Game and 2.Qh5; B3 held Scotch, Four Knights and Ponziani.
- **Plans and games apart from their openings.** The three Evans plans, the Evergreen model game
  and the Kasparov–Anand Evans were in three different places.
- **No place for fundamentals,** and nothing that would sort new games as the library grows.

## About ECO codes

There are 500 ECO codes (A00–E99). They are a catalogue for indexing games, not a curriculum:
most codes are sub-variations nobody needs to know by number. They group into about 25 opening
families that make up "the common openings", and those families are what the map is built on.
The codes still appear on every section, so you can search by them.

## The model: one Opening Map

Everything hangs off one map, grouped the way players think about openings:

| Group | ECO |
| --- | --- |
| 1.e4 e5 · Open Games | C20–C99 |
| 1.e4 · Semi-Open Games | B00–B99, C00–C19 |
| 1.d4 d5 · Closed Games | D00–D69 |
| 1.d4 Nf6 · Indian Defences | A45–A79, D70–D99, E00–E99 |
| Flank and other openings | A00–A44, A80–A99 |

Each group holds **sections** (Italian Game → Giuoco Piano → Evans Gambit; King's Indian →
Classical, Sämisch, Four Pawns, …), 73 in all (`src/openingMap.js`). A section is defined by
one position, and each comes with its ECO range and a short statement of the key ideas. A test
checks every section against the Lichess opening-name dataset.

**Content is placed on the map automatically by its moves**, not filed by hand:

- a chapter goes to the deepest section that all its lines share (a `[Section "id"]` tag
  overrides this);
- a game (library or Chess.com) goes to the deepest section it passes through;
- positions reached by other move orders count (sections are matched by position).

So an imported PGN collection, a newly synced Chess.com game or a line saved from the free board
lands in the right section without any filing.

What a section shows: your White and Black repertoire chapters, plans and ideas, model and
annotated games, fundamentals, library games and your own games, plus drill progress. Each
section's totals include its sub-sections.

### Sets (what a chapter is for)

| Set | Purpose | Drilled |
| --- | --- | --- |
| White, Black | Your repertoire: the moves you play | Yes |
| Ideas | Plans, ideas and annotated model games: lessons to play through | No |
| Basics | Fundamentals: main line and key ideas of each common opening | No |
| Library | Master games and club games | No |

## Using it day to day

- **Deciding what to study:** open Study → Map. Your focus openings (Evans, King's Indian) are
  pinned at the top with their progress and due count. Every section shows badges (W/B chapters,
  ideas, games, due count); search by name or ECO.
- **A section page** has the key ideas, the defining moves, sub-sections, and every chapter, plan
  and game filed there. **Explore** opens the position on the free board with the explorer.
  **Drill** drills that opening and everything beneath it.
- **Drill tab → By opening:** progress for every opening you have positions in.
- **Growing:**
  - import GM games into the Library (each lands in its section);
  - sync Chess.com games (same);
  - from any game, use *Open on free board* and *Save to chapter* (the chapter for that opening
    is suggested);
  - or use *New White/Black chapter here* in a section's ⋯ menu, which starts the chapter from
    that section's moves.
- **Pin more focus openings** from a section's ⋯ menu.

## Fundamentals curriculum (the "core" sections)

The sections marked core are the openings worth knowing in outline, whichever side you play:
Italian (Giuoco Piano, Evans, Two Knights), Ruy Lopez, Scotch, Three/Four Knights, Petrov,
Philidor, King's Gambit, Vienna; Sicilian (Alapin, Najdorf, Dragon, Sveshnikov), French
(Advance, Winawer, Tarrasch), Caro-Kann (Advance, Classical), Scandinavian, Pirc, Alekhine;
Queen's Gambit (Declined, Accepted, Slav), London; King's Indian (Classical, Sämisch,
Fianchetto), London and Trompowsky against 1...Nf6, Grünfeld, Nimzo-Indian, Queen's Indian,
Catalan, Benoni; English, Réti, Dutch.

Your repertoire already covers many of them. The **Basics** set adds 18 chapters for the rest:
Najdorf, Dragon, Sveshnikov, Winawer, Tarrasch, Caro-Kann Classical, QGD, QGA, Slav, London
(vs 1...d5), Grünfeld, Nimzo-Indian, Queen's Indian, Catalan, Benoni/Benko, Dutch, English,
Réti. Each has a main line, a key alternative or two, and the ideas in words.

## Version 2 content changes

| Version 1 | Version 2 |
| --- | --- |
| W1 Evans Gambit | Evans Gambit |
| W1b Model game: The Evergreen Game | Ideas → Model game: The Evergreen Game (Evans Gambit) |
| W2 Two Knights and other 3rd moves | Two Knights: 4.d3 · Italian: Black's rare 3rd moves |
| W3 Black's other 2nd moves | Petrov: 3.Nxe5 · Philidor: 3.d4 · Latvian Gambit · Elephant Gambit |
| W4–W7 | Sicilian: Alapin 2.c3 · Caro-Kann: Advance 3.e5 · French: Advance 3.e5 · Scandinavian: 2.exd5 |
| — | **New:** Pirc: 150 Attack · Modern: 150 Attack setup · Alekhine: Modern Variation |
| B1 Italian with 3...Bc5 | vs Italian: 3...Bc5 (and the Evans) |
| B2 Ruy Lopez | vs Ruy Lopez: Closed |
| B3 Scotch, Four Knights, Ponziani | vs Scotch · vs Three and Four Knights · vs Ponziani and 3.Be2 |
| B4 White's other 2nd moves | vs Vienna · vs King's Gambit · vs Bishop's Opening · vs Center Game and Danish · vs 2.Qh5 |
| — | **New King's Indian:** Classical 8.d5 (Mar del Plata, Bayonet, 9.Nd2) · Classical other 7th moves (Petrosian, Exchange, Gligoric) · Sämisch · Four Pawns · Averbakh · Makogonov · Fianchetto · vs 1.c4 and 1.Nf3 |
| B5–B9 | vs London · vs Jobava London · vs Barry Attack · vs Trompowsky · vs Torre · vs Colle and Zukertort |
| B6b Your game | Ideas → My game: Jobava London (annotated) |
| P1–P8 | Same plans without codes (P7 renamed "KID plan vs the Colle") + **new** KID plan: the Mar del Plata attack |

Nothing was lost: a test checks that every move and note of version 1 is in version 2, and
that every drill position still exists, so review progress carries over. On a device with
version 1, untouched bundled chapters are replaced; any you edited are kept as
"<name> (my edits)".

## Version 4 content changes

- King's Indian, Gligoric 9.Bc1: 10...Nd4 replaces 10...Ne7 (engine about -0.2 instead of -1.2).
- French Advance: 6.a3 is the first choice; the Milner-Barry Gambit stays, with a note on its risk.
- Sicilian Alapin and Caro-Kann Advance: answers to common moves that were missing.
- Italian: 3...h6 (White) and 4.Ng5? (Black), both common in beginner games.
- New chapters: weak second moves (2...f6, 2...Qf6, 2...Bc5), 1...Nc6/1...b6/1...a6, Bird's Opening,
  Larsen's Opening, and 1.g3/1.b4/1.Nc3.
- Notes name chapters instead of the old codes (W1, B3) and no longer refer to a reference book.

## Version 5 content changes

A note on a move is shown in the drills as the reason for it. The first moves of the main
openings now have a plain reason, and notes about a whole chapter sit at its start instead.

## Version 8 content changes

Two more weapons in the Italian as White, next to the Evans Gambit: the **Fried Liver** (4.Ng5
against 3...Nf6) and **Dubov's gambit** (4.c3, 5.d4 and 6.b4 against 3...Bc5). Both chapters hold the
moves of their guides. The quiet 4.d3 stays as a second choice against 3...Nf6, and 4.b4 and 4.c3
are both right against 3...Bc5: a lesson says which of the two it wants.

## Version 9 content changes

More answers in the Italian as White, chosen by what players rated 900 to 1350 on Lichess play most
in 12,418 games: 3...h6 and the four ways on after 4.d4, 3...d6, 3...Nd4, and the odd replies
3...f6, 3...Nh6 and 3...Na5; and, after the quiet 4.d3, 4...Bc5, 4...h6 and 4...d5. They are in two
new chapters. The quiet 4.d3 lines are taught among the common lines, no longer as sidelines.

## Version 10 content changes

More answers in the King's Indian as Black, for the early sidelines that players rated 900 to 1350 on
Lichess choose: 3.e3 and 4.e3, 3.d5 and 5.d5, 3.Bg5, 5.Be3 (with the slip 6.Bd3), 6.Bf4 and 6.Bg5. They
are in two new chapters. The two e3 lines are taught among the first King's Indian lines, because e3
is the commonest of these moves.

## Version 11 content changes

246 more lines in every opening, for both colours (561 in all), chosen by what players rated 900 to 1350
on Lichess play in 12,418 games: the commonest replies that had no answer yet, and the early mistakes they
make. Each opening's new moves are in a chapter of their own ("more replies"). The commonest ones are
in the group "Main lines", which the training plan teaches in the stage "Common replies".

## Quality checks

`node scripts/qa-lines.mjs <file.pgn>` checks every move against the Lichess masters database
and flags moves masters rarely play there (under 3% and under 25 games).

- All 876 moves of the new content pass, with no positions too thin to judge.
- In the version 1 repertoire, 16 of 1,450 moves are flagged. Almost all are rare opponent moves,
  which are worth preparing for: the Blackburne Shilling, the Stafford Gambit, odd London tries.
- Two flagged moves are your own and worth a look:
  - **vs Jobava London:** 12...Nfd7 after Ne5. Masters play 12...Nc6 63% of the time.
  - **Italian plan (White):** a4 before Nbd2. Masters play Nbd2 88% of the time.
